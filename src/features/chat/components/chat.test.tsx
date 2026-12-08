import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { UIMessage } from "ai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { QuestionUsage } from "@/features/billing/plan";
import { CHAT_ERROR_MESSAGES, FAQ_ITEMS } from "../constants";
import { Chat } from "./chat";

/** /api/chat の UI メッセージストリーム（SSE）を、テストから少しずつ流せるようにする */
const createChatStream = () => {
  const encoder = new TextEncoder();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
  });
  const send = (chunk: Record<string, unknown>) =>
    controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\n`));

  return {
    response: new Response(body, {
      headers: {
        "content-type": "text/event-stream",
        "x-vercel-ai-ui-message-stream": "v1",
      },
    }),
    start: () => {
      send({ type: "start" });
      send({ type: "text-start", id: "t1" });
    },
    delta: (text: string) =>
      send({ type: "text-delta", id: "t1", delta: text }),
    error: (errorText: string) => send({ type: "error", errorText }),
    finish: () => {
      send({ type: "text-end", id: "t1" });
      send({ type: "finish" });
      controller.enqueue(encoder.encode("data: [DONE]\n\n"));
      controller.close();
    },
  };
};

const fetchMock = vi.fn<typeof fetch>();

const CONVERSATION_ID = "0b6f6c87-f9e5-4d3a-ac2f-827ef655166c";

const setup = (
  initialMessages: UIMessage[] = [],
  initialUsage: QuestionUsage | null = null,
) => {
  const user = userEvent.setup({ delay: null });
  render(
    <Chat
      conversationId={CONVERSATION_ID}
      initialMessages={initialMessages}
      initialUsage={initialUsage}
    />,
  );
  const input = screen.getByRole("textbox", { name: "メッセージ" });
  const sendButton = screen.getByRole("button", { name: "送信" });
  return { user, input, sendButton };
};

const getLog = () => screen.getByRole("log", { name: "会話" });

describe("Chat", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("最初の画面によくある質問のボタンが4つある", () => {
    setup();
    for (const { label } of FAQ_ITEMS) {
      expect(screen.getByRole("button", { name: label })).toBeInTheDocument();
    }
    expect(FAQ_ITEMS).toHaveLength(4);
  });

  it("保存済みの発言があれば、最初の画面ではなく会話の続きを表示する", async () => {
    const stream = createChatStream();
    fetchMock.mockResolvedValue(stream.response);
    const { user, input } = setup([
      { id: "u0", role: "user", parts: [{ type: "text", text: "前の質問" }] },
      {
        id: "a0",
        role: "assistant",
        parts: [{ type: "text", text: "前の返事" }],
      },
    ]);

    const log = getLog();
    expect(within(log).getByText("前の質問")).toBeInTheDocument();
    expect(within(log).getByText("前の返事")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: FAQ_ITEMS[0].label }),
    ).not.toBeInTheDocument();

    await user.type(input, "続きの質問{Enter}");
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(body.message.parts[0].text).toBe("続きの質問");
    stream.start();
    stream.delta("続きの返事");
    stream.finish();
    expect(await within(log).findByText("続きの返事")).toBeInTheDocument();
  });

  it("空・空白だけでは送れない", async () => {
    const { user, input, sendButton } = setup();
    expect(sendButton).toBeDisabled();

    await user.type(input, "   ");
    expect(sendButton).toBeDisabled();
    await user.keyboard("{Enter}");

    expect(screen.queryByRole("log")).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("Enter で /api/chat に送り、返事を届いた分から吹き出しに足していく", async () => {
    const stream = createChatStream();
    fetchMock.mockResolvedValue(stream.response);
    const { user, input } = setup();

    await user.type(input, "経費の締め日は？{Enter}");

    const log = getLog();
    expect(within(log).getByText("経費の締め日は？")).toBeInTheDocument();
    expect(input).toHaveValue("");
    expect(await within(log).findByRole("status")).toHaveTextContent("入力中");

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/chat");
    // 過去の発言はサーバーが DB から読むので、送るのは会話の ID と新しい発言だけ
    const body = JSON.parse(String(init?.body));
    expect(body.id).toBe(CONVERSATION_ID);
    expect(body.message).toMatchObject({
      role: "user",
      parts: [{ type: "text", text: "経費の締め日は？" }],
    });
    expect(body.messages).toBeUndefined();

    stream.start();
    stream.delta("締め日は");
    expect(await within(log).findByText("締め日は")).toBeInTheDocument();
    expect(within(log).queryByRole("status")).not.toBeInTheDocument();

    stream.delta("担当部署に確認してください");
    expect(
      await within(log).findByText("締め日は担当部署に確認してください"),
    ).toBeInTheDocument();

    stream.finish();
  });

  it("返事の途中は送信ボタンを押せず、Enter でも送らない", async () => {
    const stream = createChatStream();
    fetchMock.mockResolvedValue(stream.response);
    const { user, input, sendButton } = setup();

    await user.type(input, "1つ目{Enter}");
    stream.start();
    stream.delta("途中");
    await within(getLog()).findByText("途中");

    await user.type(input, "2つ目");
    expect(sendButton).toBeDisabled();
    await user.keyboard("{Enter}");
    expect(input).toHaveValue("2つ目");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    stream.finish();
    await vi.waitFor(() => expect(sendButton).toBeEnabled());
  });

  it("Shift+Enter では送信せずに改行する", async () => {
    const { user, input } = setup();

    await user.type(input, "1行目{Shift>}{Enter}{/Shift}2行目");

    expect(input).toHaveValue("1行目\n2行目");
    expect(screen.queryByRole("log")).not.toBeInTheDocument();
  });

  it("日本語入力の変換確定の Enter では送信しない", async () => {
    const { user, input } = setup();

    await user.type(input, "けいひ");
    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    fireEvent.keyDown(input, { key: "Enter", keyCode: 229 });

    expect(input).toHaveValue("けいひ");
    expect(screen.queryByRole("log")).not.toBeInTheDocument();
  });

  it("送信ボタンでも送れる", async () => {
    fetchMock.mockResolvedValue(createChatStream().response);
    const { user, input, sendButton } = setup();

    await user.type(input, "ボタンで送信");
    await user.click(sendButton);

    expect(within(getLog()).getByText("ボタンで送信")).toBeInTheDocument();
  });

  it("よくある質問のボタンを押すと、その質問を送る", async () => {
    fetchMock.mockResolvedValue(createChatStream().response);
    const { user } = setup();
    const faq = FAQ_ITEMS[0];

    await user.click(screen.getByRole("button", { name: faq.label }));

    expect(within(getLog()).getByText(faq.question)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: faq.label }),
    ).not.toBeInTheDocument();
  });

  describe("エラーのとき日本語の案内を出す", () => {
    const sendAndGetAlert = async () => {
      const { user, input } = setup();
      await user.type(input, "こんにちは{Enter}");
      return within(getLog()).findByRole("alert");
    };

    it("キーの誤り（401）", async () => {
      fetchMock.mockResolvedValue(
        new Response("unauthorized", { status: 500 }),
      );
      expect(await sendAndGetAlert()).toHaveTextContent(
        CHAT_ERROR_MESSAGES.unauthorized,
      );
    });

    it("上限（429）：返事の途中で届いたエラー", async () => {
      const stream = createChatStream();
      fetchMock.mockResolvedValue(stream.response);
      const alert = sendAndGetAlert();
      stream.start();
      stream.error("rate_limit");
      stream.finish();

      expect(await alert).toHaveTextContent(CHAT_ERROR_MESSAGES.rate_limit);
    });

    it("履歴の保存・読み込みの失敗", async () => {
      fetchMock.mockResolvedValue(new Response("storage", { status: 500 }));
      expect(await sendAndGetAlert()).toHaveTextContent(
        CHAT_ERROR_MESSAGES.storage,
      );
    });

    it("通信エラー", async () => {
      fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
      expect(await sendAndGetAlert()).toHaveTextContent(
        CHAT_ERROR_MESSAGES.network,
      );
    });

    it("エラーの中身は画面に出さない", async () => {
      const secret = "sk-or-v1-secret-key-in-error";
      fetchMock.mockResolvedValue(new Response(secret, { status: 500 }));

      expect(await sendAndGetAlert()).toHaveTextContent(
        CHAT_ERROR_MESSAGES.network,
      );
      expect(screen.queryByText(new RegExp(secret))).not.toBeInTheDocument();
    });

    it("エラーの後にもう一度送れる", async () => {
      fetchMock.mockResolvedValueOnce(
        new Response("rate_limit", { status: 500 }),
      );
      const { user, input } = setup();
      await user.type(input, "1回目{Enter}");
      await within(getLog()).findByRole("alert");

      const stream = createChatStream();
      fetchMock.mockResolvedValueOnce(stream.response);
      await user.type(input, "2回目{Enter}");
      stream.start();
      stream.delta("届きました");
      stream.finish();

      expect(
        await within(getLog()).findByText("届きました"),
      ).toBeInTheDocument();
      expect(within(getLog()).queryByRole("alert")).not.toBeInTheDocument();
    });
  });

  describe("今日の質問回数", () => {
    const FREE_USAGE: QuestionUsage = { plan: "free", used: 3, limit: 10 };

    it("残りの回数とプランを出し、無料プランなら有料プランへのリンクを出す", () => {
      setup([], FREE_USAGE);
      expect(screen.getByText(/今日あと/)).toHaveTextContent(
        "今日あと7回（無料プラン） / 1 日 10 回",
      );
      expect(
        screen.getByRole("link", { name: "有料プランへ" }),
      ).toHaveAttribute("href", "/plan");
    });

    it("送ると残りが 1 つ減る", async () => {
      fetchMock.mockResolvedValue(createChatStream().response);
      const { user, input } = setup([], FREE_USAGE);
      await user.type(input, "質問{Enter}");
      expect(screen.getByText(/今日あと/)).toHaveTextContent("今日あと6回");
    });

    it("上限で断られたら、案内を出して残りを 0 にする", async () => {
      fetchMock.mockResolvedValue(
        new Response("quota_exceeded", { status: 429 }),
      );
      const { user, input } = setup([], FREE_USAGE);
      await user.type(input, "質問{Enter}");

      expect(await within(getLog()).findByRole("alert")).toHaveTextContent(
        CHAT_ERROR_MESSAGES.quota_exceeded,
      );
      expect(screen.getByText(/今日あと/)).toHaveTextContent("今日あと0回");
    });

    it("回数を読めなかったときは出さない", () => {
      setup([], null);
      expect(screen.queryByText(/今日あと/)).not.toBeInTheDocument();
    });
  });
});
