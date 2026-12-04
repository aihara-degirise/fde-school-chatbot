import { afterEach, describe, expect, it, vi } from "vitest";
import { replaceAllChunks, searchChunks } from "./knowledge-store";

// Supabase には接続しない。rpc の呼び出しを記録し、決めた結果を返す
const supabase = vi.hoisted(() => {
  const calls: unknown[][] = [];
  const state: { result: { data: unknown; error: unknown } } = {
    result: { data: null, error: null },
  };
  const client = {
    rpc: async (...args: unknown[]) => {
      calls.push(args);
      return state.result;
    },
  };
  return { calls, state, client };
});

vi.mock("@/lib/supabase", () => ({
  createSupabaseServerClient: () => supabase.client,
}));

const chunk = {
  id: "REG-FIN-001#5",
  docId: "REG-FIN-001",
  docTitle: "経費規程",
  anchor: "5",
  heading: "第5条（締め日と申請期限）",
  content: "本文",
  effectiveDate: "2026-04-01",
};

describe("knowledge-store", () => {
  afterEach(() => {
    supabase.calls.length = 0;
    supabase.state.result = { data: null, error: null };
  });

  it("replaceAllChunks は列名を DB の形にして 1 回の rpc で入れ替える", async () => {
    supabase.state.result = { data: 1, error: null };

    await expect(
      replaceAllChunks([{ ...chunk, embedding: [0.1, 0.2] }]),
    ).resolves.toBe(1);
    expect(supabase.calls).toEqual([
      [
        "replace_knowledge_chunks",
        {
          p_chunks: [
            {
              id: "REG-FIN-001#5",
              doc_id: "REG-FIN-001",
              doc_title: "経費規程",
              anchor: "5",
              heading: "第5条（締め日と申請期限）",
              content: "本文",
              effective_date: "2026-04-01",
              embedding: [0.1, 0.2],
            },
          ],
        },
      ],
    ]);
  });

  it("searchChunks はベクトルを pgvector の文字列で渡し、結果をアプリの形にする", async () => {
    supabase.state.result = {
      data: [
        {
          id: "REG-FIN-001#5",
          doc_id: "REG-FIN-001",
          doc_title: "経費規程",
          anchor: "5",
          heading: "第5条（締め日と申請期限）",
          content: "本文",
          effective_date: "2026-04-01",
          similarity: 0.75,
        },
      ],
      error: null,
    };

    await expect(searchChunks([0.1, 0.2], 5)).resolves.toEqual([
      { ...chunk, similarity: 0.75 },
    ]);
    expect(supabase.calls).toEqual([
      [
        "match_knowledge_chunks",
        { query_embedding: "[0.1,0.2]", match_count: 5 },
      ],
    ]);
  });

  it("DB のエラーはそのまま投げる（呼び出し側でログに残す）", async () => {
    const error = new Error("db error");
    supabase.state.result = { data: null, error };

    await expect(searchChunks([0.1], 5)).rejects.toBe(error);
  });
});
