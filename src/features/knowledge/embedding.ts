import { embed, embedMany } from "ai";
import { createGeminiProvider } from "@/lib/gemini";

/**
 * 社内資料の埋め込み（Gemini Embedding 2。社内のキー中継を通す。ADR-0005・ADR-0006）。サーバー専用。
 * 次元を変えたら supabase/migrations の vector(1536) も変え、pnpm rag:ingest で作り直す。
 */
export const EMBEDDING_MODEL_ID = "gemini-embedding-2";
export const EMBEDDING_DIMENSIONS = 1536;

function getEmbeddingModel() {
  return createGeminiProvider().embeddingModel(EMBEDDING_MODEL_ID);
}

const providerOptions = (
  taskType: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY",
) => ({
  google: { outputDimensionality: EMBEDDING_DIMENSIONS, taskType },
});

/** 資料のチャンクを埋め込む（取り込みのとき） */
export async function embedDocuments(values: string[]): Promise<number[][]> {
  const { embeddings } = await embedMany({
    model: getEmbeddingModel(),
    values,
    providerOptions: providerOptions("RETRIEVAL_DOCUMENT"),
  });
  return embeddings;
}

/** 質問を埋め込む（検索のとき） */
export async function embedQuery(
  value: string,
  abortSignal?: AbortSignal,
): Promise<number[]> {
  const { embedding } = await embed({
    model: getEmbeddingModel(),
    value,
    abortSignal,
    // チャットの待ち時間を延ばさないよう、やり直さない（失敗したら資料なしで答える）
    maxRetries: 0,
    providerOptions: providerOptions("RETRIEVAL_QUERY"),
  });
  return embedding;
}
