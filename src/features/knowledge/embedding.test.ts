import { afterEach, describe, expect, it, vi } from "vitest";
import { EMBEDDING_DIMENSIONS, embedDocuments, embedQuery } from "./embedding";

const { embed, embedMany, embeddingModel } = vi.hoisted(() => ({
  embed: vi.fn(async () => ({ embedding: [0.1] })),
  embedMany: vi.fn(async () => ({ embeddings: [[0.1]] })),
  embeddingModel: vi.fn((id: string) => ({ modelId: id })),
}));
vi.mock("ai", () => ({ embed, embedMany }));
vi.mock("@ai-sdk/google-vertex", () => ({
  createVertex: () => ({ embeddingModel }),
}));

describe("embedding", () => {
  afterEach(() => vi.unstubAllEnvs());

  // Vertex AI のプロバイダは providerOptions.vertex を読む。名前を誤ると次元の指定が効かず、
  // 3072 次元が返って pgvector（1536 次元）と合わなくなる
  it("質問は RETRIEVAL_QUERY・1536 次元で、やり直さずに埋め込む", async () => {
    vi.stubEnv("GOOGLE_VERTEX_PROJECT", "test-project");
    await embedQuery("出張の日当は？");
    expect(embeddingModel).toHaveBeenCalledWith("gemini-embedding-2");
    expect(embed).toHaveBeenCalledWith(
      expect.objectContaining({
        value: "出張の日当は？",
        maxRetries: 0,
        providerOptions: {
          vertex: {
            outputDimensionality: EMBEDDING_DIMENSIONS,
            taskType: "RETRIEVAL_QUERY",
          },
        },
      }),
    );
  });

  it("資料は RETRIEVAL_DOCUMENT・1536 次元で埋め込む", async () => {
    vi.stubEnv("GOOGLE_VERTEX_PROJECT", "test-project");
    await embedDocuments(["第1条"]);
    expect(embedMany).toHaveBeenCalledWith(
      expect.objectContaining({
        values: ["第1条"],
        providerOptions: {
          vertex: {
            outputDimensionality: EMBEDDING_DIMENSIONS,
            taskType: "RETRIEVAL_DOCUMENT",
          },
        },
      }),
    );
  });
});
