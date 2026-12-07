import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ConversationNotOwnedError,
  getMessageText,
  listConversations,
  loadMessages,
  saveMessage,
  toConversationTitle,
} from "./chat-store";
import { CONVERSATION_LIST_LIMIT, CONVERSATION_TITLE_MAX } from "./constants";

// Supabase には接続しない。クエリの組み立て（呼ばれたメソッドと引数）を記録し、結果を返す。
// クエリを await するたびに queue の先頭を返し、空なら result を返す
const supabase = vi.hoisted(() => {
  type Result = { data: unknown; error: unknown };
  const calls: { method: string; args: unknown[] }[] = [];
  const state: { result: Result; queue: Result[] } = {
    result: { data: [], error: null },
    queue: [],
  };
  const next = () => state.queue.shift() ?? state.result;
  const builder: Record<string, unknown> = {};
  for (const method of ["from", "select", "eq", "order", "limit"]) {
    builder[method] = (...args: unknown[]) => {
      calls.push({ method, args });
      return builder;
    };
  }
  builder.maybeSingle = async () => {
    calls.push({ method: "maybeSingle", args: [] });
    return next();
  };
  // biome-ignore lint/suspicious/noThenProperty: supabase-js のクエリと同じく await できる偽物にするため
  builder.then = (resolve: (value: unknown) => void) => resolve(next());
  builder.rpc = async (...args: unknown[]) => {
    calls.push({ method: "rpc", args });
    return { error: next().error };
  };
  return { calls, state, client: builder };
});

const USER_ID = "user-1";
/** 会話の持ち主の確認（1 回目のクエリ）の結果 */
const ownedBy = (userId: string | null) => ({
  data: { user_id: userId },
  error: null,
});

vi.mock("@/lib/supabase", () => ({
  createSupabaseServerClient: () => supabase.client,
}));

const called = (method: string) =>
  supabase.calls.filter((call) => call.method === method).map((c) => c.args);

describe("toConversationTitle", () => {
  it("短い質問はそのまま名前にする", () => {
    expect(toConversationTitle("経費の締め日は？")).toBe("経費の締め日は？");
  });

  it("改行や連続した空白は 1 つの空白にまとめる", () => {
    expect(toConversationTitle("  1行目\n\n2行目  ")).toBe("1行目 2行目");
  });

  it("長い質問は上限で切り、… を付ける", () => {
    const title = toConversationTitle("あ".repeat(CONVERSATION_TITLE_MAX + 10));
    expect(title).toBe(`${"あ".repeat(CONVERSATION_TITLE_MAX)}…`);
  });

  it("上限の位置にある絵文字を途中で切らない", () => {
    const text = `${"あ".repeat(CONVERSATION_TITLE_MAX - 1)}😀😀`;
    const title = toConversationTitle(text);
    expect(title).toBe(`${"あ".repeat(CONVERSATION_TITLE_MAX - 1)}😀…`);
    expect(title.isWellFormed()).toBe(true);
  });
});

describe("getMessageText", () => {
  it("text パーツだけをつなぐ", () => {
    expect(
      getMessageText({
        id: "m1",
        role: "assistant",
        parts: [
          { type: "step-start" },
          { type: "text", text: "締め日は" },
          { type: "text", text: "月末です" },
        ],
      }),
    ).toBe("締め日は月末です");
  });
});

describe("Supabase の読み書き", () => {
  afterEach(() => {
    supabase.calls.length = 0;
    supabase.state.result = { data: [], error: null };
    supabase.state.queue = [];
  });

  it("loadMessages：自分の会話なら、直近 limit 件を古い順にして返す", async () => {
    supabase.state.queue = [
      ownedBy(USER_ID),
      // DB は新しい順に返す
      {
        data: [
          { id: "a1", role: "assistant", parts: [{ type: "text", text: "2" }] },
          { id: "u1", role: "user", parts: [{ type: "text", text: "1" }] },
        ],
        error: null,
      },
    ];

    const messages = await loadMessages("conv-1", USER_ID, { limit: 20 });

    expect(messages.map((m) => m.id)).toEqual(["u1", "a1"]);
    expect(called("from")).toEqual([["conversations"], ["messages"]]);
    expect(called("eq")).toEqual([
      ["id", "conv-1"],
      ["conversation_id", "conv-1"],
    ]);
    expect(called("order")[0]).toEqual(["created_at", { ascending: false }]);
    expect(called("limit")).toEqual([[20]]);
  });

  it("loadMessages：limit が無ければ全部読む", async () => {
    supabase.state.queue = [ownedBy(USER_ID)];
    await loadMessages("conv-1", USER_ID);
    expect(called("limit")).toEqual([]);
  });

  it("loadMessages：まだ無い会話は空（発言は読まない）", async () => {
    supabase.state.queue = [{ data: null, error: null }];
    await expect(loadMessages("conv-1", USER_ID)).resolves.toEqual([]);
    expect(called("from")).toEqual([["conversations"]]);
  });

  it("loadMessages：別の人の会話は読まずに ConversationNotOwnedError を投げる", async () => {
    supabase.state.queue = [ownedBy("someone-else")];
    await expect(loadMessages("conv-1", USER_ID)).rejects.toBeInstanceOf(
      ConversationNotOwnedError,
    );
    expect(called("from")).toEqual([["conversations"]]);
  });

  it("loadMessages：ログイン前の持ち主のいない会話も開かせない", async () => {
    supabase.state.queue = [ownedBy(null)];
    await expect(loadMessages("conv-1", USER_ID)).rejects.toBeInstanceOf(
      ConversationNotOwnedError,
    );
  });

  it("loadMessages：DB のエラーはそのまま投げる", async () => {
    const error = new Error("db");
    supabase.state.result = { data: null, error };
    await expect(loadMessages("conv-1", USER_ID)).rejects.toBe(error);
  });

  it("saveMessage：持ち主と一緒に、会話と発言を save_message でまとめて保存する", async () => {
    await saveMessage("conv-1", USER_ID, {
      id: "u1",
      role: "user",
      parts: [{ type: "text", text: "経費の締め日は？" }],
    });

    expect(called("rpc")).toEqual([
      [
        "save_message",
        {
          p_conversation_id: "conv-1",
          p_user_id: USER_ID,
          p_title: "経費の締め日は？",
          p_id: "u1",
          p_role: "user",
          p_parts: [{ type: "text", text: "経費の締め日は？" }],
        },
      ],
    ]);
  });

  it("saveMessage：DB のエラーはそのまま投げる", async () => {
    const error = new Error("db");
    supabase.state.result = { data: null, error };
    await expect(
      saveMessage("conv-1", USER_ID, {
        id: "u1",
        role: "user",
        parts: [{ type: "text", text: "a" }],
      }),
    ).rejects.toBe(error);
  });

  it("saveMessage：DB が持ち主の違いで断ったら ConversationNotOwnedError を投げる", async () => {
    supabase.state.result = { data: null, error: { code: "42501" } };
    await expect(
      saveMessage("conv-1", USER_ID, {
        id: "u1",
        role: "user",
        parts: [{ type: "text", text: "a" }],
      }),
    ).rejects.toBeInstanceOf(ConversationNotOwnedError);
  });

  it("listConversations：自分の会話だけを新しい順に上限件数読み、画面用の形にする", async () => {
    supabase.state.result = {
      data: [{ id: "c1", title: "t", updated_at: "2026-12-04T00:00:00Z" }],
      error: null,
    };

    const conversations = await listConversations(USER_ID);

    expect(conversations).toEqual([
      { id: "c1", title: "t", updatedAt: "2026-12-04T00:00:00Z" },
    ]);
    expect(called("eq")).toEqual([["user_id", USER_ID]]);
    expect(called("order")).toEqual([["updated_at", { ascending: false }]]);
    expect(called("limit")).toEqual([[CONVERSATION_LIST_LIMIT]]);
  });
});
