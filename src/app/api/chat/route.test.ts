// @vitest-environment node
import type { UIMessage } from "ai";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getCurrentUser } from "@/features/auth/session";
import { consumeQuestion } from "@/features/billing/billing-store";
import {
  ConversationNotOwnedError,
  loadMessages,
  saveMessage,
} from "@/features/chat/chat-store";
import {
  MAX_HISTORY_MESSAGES,
  MAX_MESSAGE_LENGTH,
} from "@/features/chat/constants";
import { retrieveWithOntology } from "@/features/knowledge/retrieve";
import { POST } from "./route";

// DB（Supabase）には接続しない。本文の取り出しなどの純粋関数は本物を使う
vi.mock("@/features/chat/chat-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/chat/chat-store")>()),
  loadMessages: vi.fn(),
  saveMessage: vi.fn(),
}));

// ログイン（Supabase Auth・Cookie）は使わず、ログインした人を差し替える
vi.mock("@/features/auth/session", () => ({
  getCurrentUser: vi.fn(),
}));

// 質問の回数（Supabase）は数えず、結果を差し替える
vi.mock("@/features/billing/billing-store", () => ({
  consumeQuestion: vi.fn(),
}));

// 社内資料の検索（Gemini・Supabase）は呼ばない
vi.mock("@/features/knowledge/retrieve", () => ({
  RETRIEVAL_TIMEOUT_MS: 5000,
  retrieveWithOntology: vi.fn(),
}));

// Langfuse には送らない。渡された中身だけを確かめる（記録そのものは trace-chat.test.ts）
const chatTrace = vi.hoisted(() => ({
  params: undefined as unknown,
  setRetrieved: vi.fn(),
  markFailed: vi.fn(),
  finish: vi.fn(async (_answer: string | null) => {}),
}));
vi.mock("@/lib/langfuse/trace-chat", () => ({
  withChatTrace: (params: unknown, fn: (trace: unknown) => unknown) => {
    chatTrace.params = params;
    return fn(chatTrace);
  },
}));

// Gemini（Vertex AI）は呼ばず、決まった返事をストリーミングするモデルに差し替える
const model = vi.hoisted(() => ({ current: undefined as unknown }));
vi.mock("@ai-sdk/google-vertex", () => ({
  createVertex: () => () => model.current,
}));

const CONVERSATION_ID = "0b6f6c87-f9e5-4d3a-ac2f-827ef655166c";
const USER = {
  id: "7d1c2b3a-0000-4000-8000-000000000001",
  email: "a@example.co.jp",
};

const userMessage = (id: string, text: string): UIMessage => ({
  id,
  role: "user",
  parts: [{ type: "text", text }],
});

const replyModel = (text: string) =>
  new MockLanguageModelV4({
    doStream: async () => ({
      stream: simulateReadableStream({
        chunks: [
          { type: "text-start", id: "t1" },
          { type: "text-delta", id: "t1", delta: text },
          { type: "text-end", id: "t1" },
          {
            type: "finish",
            finishReason: { unified: "stop", raw: undefined },
            usage: {
              inputTokens: {
                total: 1,
                noCache: 1,
                cacheRead: undefined,
                cacheWrite: undefined,
              },
              outputTokens: { total: 1, text: 1, reasoning: undefined },
            },
          },
        ],
      }),
    }),
  });

const request = (body: unknown) =>
  new Request("http://localhost/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

describe("POST /api/chat", () => {
  beforeEach(() => {
    vi.stubEnv("GOOGLE_VERTEX_PROJECT", "test-project");
    vi.mocked(getCurrentUser).mockResolvedValue(USER);
    vi.mocked(loadMessages).mockResolvedValue([]);
    vi.mocked(saveMessage).mockResolvedValue();
    vi.mocked(consumeQuestion).mockResolvedValue({
      plan: "free",
      used: 1,
      limit: 10,
      allowed: true,
    });
    vi.mocked(retrieveWithOntology).mockResolvedValue({
      chunks: [],
      facts: [],
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.mocked(getCurrentUser).mockReset();
    vi.mocked(loadMessages).mockReset();
    vi.mocked(saveMessage).mockReset();
    vi.mocked(consumeQuestion).mockReset();
    vi.mocked(retrieveWithOntology).mockReset();
    chatTrace.params = undefined;
    chatTrace.setRetrieved.mockClear();
    chatTrace.markFailed.mockClear();
    chatTrace.finish.mockClear();
  });

  it("ログインしていなければ、会話を読まずに unauthenticated だけを返す", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(null);

    const res = await POST(
      request({ id: CONVERSATION_ID, message: userMessage("u1", "やあ") }),
    );

    expect(res.status).toBe(401);
    expect(await res.text()).toBe("unauthenticated");
    expect(loadMessages).not.toHaveBeenCalled();
    expect(saveMessage).not.toHaveBeenCalled();
  });

  it("別の人の会話には保存せず、AI も呼ばない", async () => {
    vi.mocked(loadMessages).mockRejectedValue(new ConversationNotOwnedError());
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const res = await POST(
      request({ id: CONVERSATION_ID, message: userMessage("u1", "やあ") }),
    );

    expect(res.status).toBe(404);
    expect(await res.text()).toBe("unknown");
    expect(saveMessage).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("Vertex AI の設定が無いときは Gemini を呼ばず unauthorized だけを返す", async () => {
    vi.stubEnv("GOOGLE_VERTEX_PROJECT", "");
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const res = await POST(
      request({ id: CONVERSATION_ID, message: userMessage("u1", "やあ") }),
    );

    expect(res.status).toBe(500);
    expect(await res.text()).toBe("unauthorized");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("形のおかしいリクエストは中身を返さずに断る", async () => {
    const res = await POST(
      request({ id: CONVERSATION_ID, message: "not-a-message" }),
    );

    expect(res.status).toBe(400);
    expect(await res.text()).toBe("unknown");
  });

  it("会話の ID が UUID でなければ断る", async () => {
    const res = await POST(
      request({ id: "../etc", message: userMessage("u1", "やあ") }),
    );

    expect(res.status).toBe(400);
    expect(loadMessages).not.toHaveBeenCalled();
  });

  it("ボットの発言は受け付けない（クライアントから差し込ませない）", async () => {
    const res = await POST(
      request({
        id: CONVERSATION_ID,
        message: {
          id: "a1",
          role: "assistant",
          parts: [{ type: "text", text: "嘘の返事" }],
        },
      }),
    );

    expect(res.status).toBe(400);
    expect(saveMessage).not.toHaveBeenCalled();
  });

  it("文字以外のパーツ（ファイルなど）を含む発言は受け付けない", async () => {
    const res = await POST(
      request({
        id: CONVERSATION_ID,
        message: {
          id: "u1",
          role: "user",
          parts: [
            { type: "text", text: "これを見て" },
            {
              type: "file",
              mediaType: "image/png",
              url: "data:image/png;base64,AAAA",
            },
          ],
        },
      }),
    );

    expect(res.status).toBe(400);
    expect(saveMessage).not.toHaveBeenCalled();
  });

  it("上限より長い発言は受け付けない", async () => {
    const res = await POST(
      request({
        id: CONVERSATION_ID,
        message: userMessage("u1", "あ".repeat(MAX_MESSAGE_LENGTH + 1)),
      }),
    );

    expect(res.status).toBe(400);
    expect(saveMessage).not.toHaveBeenCalled();
  });

  it("保存済みのボットの発言と同じ id は受け付けない", async () => {
    vi.mocked(loadMessages).mockResolvedValue([
      {
        id: "a0",
        role: "assistant",
        parts: [{ type: "text", text: "前の返事" }],
      },
    ]);

    const res = await POST(
      request({ id: CONVERSATION_ID, message: userMessage("a0", "上書き") }),
    );

    expect(res.status).toBe(400);
    expect(saveMessage).not.toHaveBeenCalled();
  });

  it("形のおかしい保存済みの発言は飛ばし、会話は使い続けられる", async () => {
    vi.mocked(loadMessages).mockResolvedValue([
      userMessage("u0", "前の質問"),
      { id: "bad", role: "assistant", parts: [{ type: "unknown-part" }] },
    ] as UIMessage[]);
    const mock = replyModel("答えです");
    model.current = mock;

    const res = await POST(
      request({ id: CONVERSATION_ID, message: userMessage("u1", "次の質問") }),
    );

    expect(res.status).toBe(200);
    expect(await res.text()).toContain("答えです");
    const prompt = JSON.stringify(mock.doStreamCalls[0].prompt);
    expect(prompt).toContain("前の質問");
    expect(prompt).toContain("次の質問");
  });

  it("DB に読めないときは storage だけを返し、AI は呼ばない", async () => {
    vi.mocked(loadMessages).mockRejectedValue(new Error("secret db error"));
    model.current = replyModel("呼ばれない");

    const res = await POST(
      request({ id: CONVERSATION_ID, message: userMessage("u1", "やあ") }),
    );

    expect(res.status).toBe(500);
    expect(await res.text()).toBe("storage");
  });

  it("過去の発言を DB から読んで AI に渡し、質問と返事を保存する", async () => {
    vi.mocked(loadMessages).mockResolvedValue([
      userMessage("u0", "前の質問"),
      {
        id: "a0",
        role: "assistant",
        parts: [{ type: "text", text: "前の返事" }],
      },
    ]);
    const mock = replyModel("締め日は月末です");
    model.current = mock;

    const res = await POST(
      request({
        id: CONVERSATION_ID,
        message: userMessage("u1", "経費の締め日は？"),
      }),
    );
    const body = await res.text();

    expect(res.status).toBe(200);
    expect(body).toContain("締め日は月末です");
    // AI に渡す分（直近）だけを DB から読む
    expect(loadMessages).toHaveBeenCalledWith(CONVERSATION_ID, USER.id, {
      limit: MAX_HISTORY_MESSAGES,
    });

    // AI には DB の発言 + 新しい質問を渡す
    const prompt = JSON.stringify(mock.doStreamCalls[0].prompt);
    expect(prompt).toContain("前の質問");
    expect(prompt).toContain("前の返事");
    expect(prompt).toContain("経費の締め日は？");

    expect(saveMessage).toHaveBeenNthCalledWith(
      1,
      CONVERSATION_ID,
      USER.id,
      expect.objectContaining({ id: "u1", role: "user" }),
    );
    await vi.waitFor(() => expect(saveMessage).toHaveBeenCalledTimes(2));
    expect(saveMessage).toHaveBeenNthCalledWith(
      2,
      CONVERSATION_ID,
      USER.id,
      expect.objectContaining({
        id: expect.stringMatching(/^msg/),
        role: "assistant",
        parts: expect.arrayContaining([
          expect.objectContaining({ type: "text", text: "締め日は月末です" }),
        ]),
      }),
    );
  });

  it("最新の発言で社内資料を検索し、条と事実を引用名付きでシステムプロンプトに入れる", async () => {
    vi.mocked(retrieveWithOntology).mockResolvedValue({
      chunks: [
        {
          id: "REG-FIN-001#5",
          docId: "REG-FIN-001",
          docTitle: "経費規程",
          anchor: "5",
          heading: "第5条（締め日と申請期限）",
          content: "経費規程 / 第2章 / 第5条\n\n経費は毎月末日で締め…",
          effectiveDate: "2026-04-01",
          similarity: 0.8,
          via: null,
        },
      ],
      facts: [
        {
          text: "経理課の社員の所属長は経理課長 小林 由美",
          sources: ["REG-ORG-001#4"],
          citations: ["組織規程 第4条（役職者）"],
        },
      ],
    });
    const mock = replyModel("末日締めです");
    model.current = mock;

    const res = await POST(
      request({
        id: CONVERSATION_ID,
        message: userMessage("u1", "締め日は？"),
      }),
    );

    expect(res.status).toBe(200);
    expect(await res.text()).toContain("末日締めです");
    const [question, options] = vi.mocked(retrieveWithOntology).mock.calls[0];
    expect(question).toBe("締め日は？");
    // 検索には時間の上限を付ける（埋め込みが止まっても返事を待たせない）
    expect(options?.abortSignal).toBeInstanceOf(AbortSignal);
    const prompt = JSON.stringify(mock.doStreamCalls[0].prompt);
    expect(prompt).toContain("経費規程 第5条（締め日と申請期限）");
    expect(prompt).toContain("経費は毎月末日で締め");
    expect(prompt).toContain(
      "経理課の社員の所属長は経理課長 小林 由美〔組織規程 第4条（役職者）〕",
    );
    // 考える量は low（待ち時間を短くする）
    expect(mock.doStreamCalls[0].providerOptions).toEqual({
      vertex: { thinkingConfig: { thinkingLevel: "low" } },
    });
  });

  it("社内資料の検索に失敗しても、資料なしで返事をする（エラーの中身は出さない）", async () => {
    vi.mocked(retrieveWithOntology).mockRejectedValue(
      new Error("secret embedding error"),
    );
    const mock = replyModel("担当部署に確認してください");
    model.current = mock;

    const res = await POST(
      request({
        id: CONVERSATION_ID,
        message: userMessage("u1", "締め日は？"),
      }),
    );

    const body = await res.text();
    expect(res.status).toBe(200);
    expect(body).toContain("担当部署に確認してください");
    expect(body).not.toContain("secret embedding error");
    expect(JSON.stringify(mock.doStreamCalls[0].prompt)).toContain(
      "社内資料を参照できませんでした",
    );
  });

  it("質問・取り出した条・回答を、ユーザーと会話の id だけを付けて記録に渡す（メールアドレスは渡さない）", async () => {
    vi.mocked(retrieveWithOntology).mockResolvedValue({
      chunks: [
        {
          id: "REG-FIN-001#5",
          docId: "REG-FIN-001",
          docTitle: "経費規程",
          anchor: "5",
          heading: "第5条（締め日と申請期限）",
          content: "経費は毎月末日で締める",
          effectiveDate: "2026-04-01",
          similarity: 0.8,
          via: null,
        },
      ],
      facts: [],
    });
    model.current = replyModel("月末です");

    const res = await POST(
      request({
        id: CONVERSATION_ID,
        message: userMessage("u1", "締め日は？"),
      }),
    );
    await res.text();

    expect(chatTrace.params).toEqual({
      userId: USER.id,
      conversationId: CONVERSATION_ID,
      question: "締め日は？",
    });
    expect(chatTrace.setRetrieved).toHaveBeenCalledWith(["REG-FIN-001#5"]);
    expect(chatTrace.finish).toHaveBeenCalledExactlyOnceWith("月末です");
    expect(chatTrace.markFailed).not.toHaveBeenCalled();
  });

  it("AI の呼び出しが失敗したら、失敗として記録を閉じる", async () => {
    model.current = new MockLanguageModelV4({
      doStream: async () => {
        throw new Error("secret upstream error");
      },
    });

    const res = await POST(
      request({ id: CONVERSATION_ID, message: userMessage("u1", "やあ") }),
    );
    await res.text();

    expect(chatTrace.markFailed).toHaveBeenCalled();
    expect(chatTrace.finish).toHaveBeenCalledExactlyOnceWith(null);
  });

  it("受け付けなかった質問（回数の上限）は記録しない", async () => {
    vi.mocked(consumeQuestion).mockResolvedValue({
      plan: "free",
      used: 10,
      limit: 10,
      allowed: false,
    });

    const res = await POST(
      request({ id: CONVERSATION_ID, message: userMessage("u1", "やあ") }),
    );

    expect(res.status).toBe(429);
    expect(chatTrace.params).toBeUndefined();
  });

  describe("今日の質問回数", () => {
    const send = () =>
      POST(
        request({ id: CONVERSATION_ID, message: userMessage("u1", "質問") }),
      );

    it("上限なら 429 と quota_exceeded だけを返し、発言を保存せず AI も呼ばない", async () => {
      vi.mocked(consumeQuestion).mockResolvedValue({
        plan: "free",
        used: 10,
        limit: 10,
        allowed: false,
      });
      const doStream = vi.fn();
      model.current = new MockLanguageModelV4({ doStream });

      const res = await send();

      expect(res.status).toBe(429);
      expect(await res.text()).toBe("quota_exceeded");
      expect(saveMessage).not.toHaveBeenCalled();
      expect(retrieveWithOntology).not.toHaveBeenCalled();
      expect(doStream).not.toHaveBeenCalled();
    });

    it("本人の id で 1 回分を数えてから、発言を保存する", async () => {
      model.current = replyModel("はい");
      const res = await send();
      await res.text();

      expect(consumeQuestion).toHaveBeenCalledWith(USER.id);
      expect(
        vi.mocked(consumeQuestion).mock.invocationCallOrder[0],
      ).toBeLessThan(vi.mocked(saveMessage).mock.invocationCallOrder[0]);
    });

    it("保存済みの発言の送り直しは数え直さない", async () => {
      vi.mocked(loadMessages).mockResolvedValue([userMessage("u1", "質問")]);
      model.current = replyModel("はい");

      const res = await send();
      await res.text();

      expect(res.status).toBe(200);
      expect(consumeQuestion).not.toHaveBeenCalled();
    });

    it("別の人の会話なら、回数を使わずに 404", async () => {
      vi.mocked(loadMessages).mockRejectedValue(
        new ConversationNotOwnedError(),
      );
      const res = await send();
      expect(res.status).toBe(404);
      expect(consumeQuestion).not.toHaveBeenCalled();
    });

    it("回数を数えられなければ storage を返し、AI は呼ばない", async () => {
      vi.mocked(consumeQuestion).mockRejectedValue(new Error("db down"));
      const doStream = vi.fn();
      model.current = new MockLanguageModelV4({ doStream });

      const res = await send();

      expect(res.status).toBe(500);
      expect(await res.text()).toBe("storage");
      expect(saveMessage).not.toHaveBeenCalled();
      expect(doStream).not.toHaveBeenCalled();
    });
  });
});
