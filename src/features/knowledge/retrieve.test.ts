// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { embedQuery } from "./embedding";
import { type RetrievedChunk, searchChunks } from "./knowledge-store";
import { retrieveKnowledge } from "./retrieve";

vi.mock("./embedding", () => ({ embedQuery: vi.fn() }));
vi.mock("./knowledge-store", () => ({ searchChunks: vi.fn() }));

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
