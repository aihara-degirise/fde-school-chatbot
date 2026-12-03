import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

const setup = () => {
  const user = userEvent.setup({ delay: null });
  render(<Chat />);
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
    expect(String(init?.body)).toContain("経費の締め日は？");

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
});
