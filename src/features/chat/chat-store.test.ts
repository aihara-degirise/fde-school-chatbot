import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getMessageText,
  listConversations,
  loadMessages,
  saveMessage,
  toConversationTitle,
} from "./chat-store";
import { CONVERSATION_LIST_LIMIT, CONVERSATION_TITLE_MAX } from "./constants";

// Supabase には接続しない。クエリの組み立て（呼ばれたメソッドと引数）を記録し、結果を返す
const supabase = vi.hoisted(() => {
  const calls: { method: string; args: unknown[] }[] = [];
  const state: { result: { data: unknown; error: unknown } } = {
    result: { data: [], error: null },
  };
  const builder: Record<string, unknown> = {};
  for (const method of ["from", "select", "eq", "order", "limit"]) {
    builder[method] = (...args: unknown[]) => {
      calls.push({ method, args });
      return builder;
    };
  }
  // biome-ignore lint/suspicious/noThenProperty: supabase-js のクエリと同じく await できる偽物にするため
  builder.then = (resolve: (value: unknown) => void) => resolve(state.result);
  builder.rpc = async (...args: unknown[]) => {
    calls.push({ method: "rpc", args });
    return { error: state.result.error };
  };
  return { calls, state, client: builder };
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
  });

  it("loadMessages：会話で絞り、直近 limit 件を古い順にして返す", async () => {
    // DB は新しい順に返す
    supabase.state.result = {
      data: [
        { id: "a1", role: "assistant", parts: [{ type: "text", text: "2" }] },
        { id: "u1", role: "user", parts: [{ type: "text", text: "1" }] },
      ],
      error: null,
    };

    const messages = await loadMessages("conv-1", { limit: 20 });

    expect(messages.map((m) => m.id)).toEqual(["u1", "a1"]);
    expect(called("from")).toEqual([["messages"]]);
    expect(called("eq")).toEqual([["conversation_id", "conv-1"]]);
    expect(called("order")[0]).toEqual(["created_at", { ascending: false }]);
    expect(called("limit")).toEqual([[20]]);
  });

  it("loadMessages：limit が無ければ全部読む", async () => {
    await loadMessages("conv-1");
    expect(called("limit")).toEqual([]);
  });

  it("loadMessages：DB のエラーはそのまま投げる", async () => {
    const error = new Error("db");
    supabase.state.result = { data: null, error };
    await expect(loadMessages("conv-1")).rejects.toBe(error);
  });

  it("saveMessage：会話と発言を save_message でまとめて保存する", async () => {
    await saveMessage("conv-1", {
      id: "u1",
      role: "user",
      parts: [{ type: "text", text: "経費の締め日は？" }],
    });

    expect(called("rpc")).toEqual([
      [
        "save_message",
        {
          p_conversation_id: "conv-1",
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
      saveMessage("conv-1", {
        id: "u1",
        role: "user",
        parts: [{ type: "text", text: "a" }],
      }),
    ).rejects.toBe(error);
  });

  it("listConversations：新しい順に上限件数を読み、画面用の形にする", async () => {
    supabase.state.result = {
      data: [{ id: "c1", title: "t", updated_at: "2026-12-04T00:00:00Z" }],
      error: null,
    };

    const conversations = await listConversations();

    expect(conversations).toEqual([
      { id: "c1", title: "t", updatedAt: "2026-12-04T00:00:00Z" },
    ]);
    expect(called("order")).toEqual([["updated_at", { ascending: false }]]);
    expect(called("limit")).toEqual([[CONVERSATION_LIST_LIMIT]]);
  });
});
