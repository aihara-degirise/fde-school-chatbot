// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { embedQuery } from "./embedding";
import {
  getChunksByIds,
  type RetrievedChunk,
  searchChunks,
} from "./knowledge-store";
import { retrieveKnowledge, retrieveWithOntology } from "./retrieve";

vi.mock("./embedding", () => ({ embedQuery: vi.fn() }));
vi.mock("./knowledge-store", () => ({
  searchChunks: vi.fn(),
  getChunksByIds: vi.fn(),
}));

const chunk = (id: string): RetrievedChunk => {
  const [docId, anchor] = id.split("#");
  return {
    id,
    docId,
    docTitle: docId,
    anchor,
    heading: anchor,
    content: id,
    effectiveDate: null,
    similarity: 0.9,
  };
};

describe("retrieveKnowledge", () => {
  beforeEach(() => {
    vi.mocked(embedQuery).mockReset().mockResolvedValue([0.1, 0.2]);
    vi.mocked(searchChunks).mockReset();
  });

  it("既定では廃止した旧版（OLD-）を除き、近い順に count 件を返す", async () => {
    vi.mocked(searchChunks).mockResolvedValue([
      chunk("OLD-HR-001#12"),
      chunk("REG-HR-001#12"),
      chunk("OLD-HR-001#11"),
      chunk("REG-HR-001#11"),
      chunk("REG-HR-001#13"),
    ]);

    const result = await retrieveKnowledge("在宅勤務の申請は？", { count: 2 });

    expect(result.map((c) => c.id)).toEqual(["REG-HR-001#12", "REG-HR-001#11"]);
    // 旧版を除いても count 件残るよう、多めに取る
    expect(vi.mocked(searchChunks).mock.calls[0][1]).toBe(20);
  });

  it("includeSuperseded なら旧版も含めて count 件だけ取る（評価の素朴な RAG 用）", async () => {
    vi.mocked(searchChunks).mockResolvedValue([chunk("OLD-HR-001#12")]);

    const result = await retrieveKnowledge("在宅勤務の申請は？", {
      count: 5,
      includeSuperseded: true,
    });

    expect(result.map((c) => c.id)).toEqual(["OLD-HR-001#12"]);
    expect(vi.mocked(searchChunks).mock.calls[0][1]).toBe(5);
  });
});

describe("retrieveWithOntology", () => {
  beforeEach(() => {
    vi.mocked(embedQuery).mockReset().mockResolvedValue([0.1, 0.2]);
    vi.mocked(searchChunks).mockReset();
    vi.mocked(getChunksByIds)
      .mockReset()
      .mockImplementation(async (ids) =>
        ids.map((id) => {
          const { similarity: _, ...rest } = chunk(id);
          return rest;
        }),
      );
  });

  it("旧版を今の版に差し替え、足した条には理由を付ける", async () => {
    vi.mocked(searchChunks).mockResolvedValue([
      chunk("OLD-HR-001#12"),
      chunk("REG-FIN-001#3"),
    ]);

    const { chunks } = await retrieveWithOntology("在宅勤務の申請は？");

    // 旧版を差し替えても 5 件残るよう多めに取り、グラフで差し替える
    expect(vi.mocked(searchChunks).mock.calls[0][1]).toBe(20);
    expect(chunks.map((c) => [c.id, c.similarity, c.via])).toEqual([
      ["REG-HR-001#12", null, "旧版の今の版"],
      ["REG-FIN-001#3", 0.9, null],
      ["REG-HR-001#3", null, "REG-FIN-001#3 からの参照"],
      ["REG-ORG-001#3", null, "REG-FIN-001#3 からの参照"],
    ]);
  });

  it("事実に根拠の引用名を付ける", async () => {
    vi.mocked(searchChunks).mockResolvedValue([]);

    const { facts } = await retrieveWithOntology("主任の宿泊費の上限は？");

    expect(facts).toEqual([
      {
        text: "主任は等級G3で、職位は一般社員（課長を補佐する呼称）",
        sources: ["REG-ORG-001#3"],
        citations: ["組織規程 第3条（職位と等級）"],
      },
    ]);
  });
});
