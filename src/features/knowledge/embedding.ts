import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { embed, embedMany } from "ai";
import { getServerEnv } from "@/env";

/**
 * 社内資料の埋め込み（Gemini Embedding 2。社内のキー中継を通す。ADR-0005）。サーバー専用。
 * 次元を変えたら supabase/migrations の vector(1536) も変え、pnpm rag:ingest で作り直す。
 */
export const EMBEDDING_MODEL_ID = "gemini-embedding-2";
export const EMBEDDING_DIMENSIONS = 1536;

export class EmbeddingNotConfiguredError extends Error {
  constructor() {
    super("GOOGLE_GEMINI_BASE_URL または GEMINI_API_KEY が設定されていない");
    this.name = "EmbeddingNotConfiguredError";
  }
}

function getEmbeddingModel() {
  const env = getServerEnv();
  if (!env.GOOGLE_GEMINI_BASE_URL || !env.GEMINI_API_KEY) {
    throw new EmbeddingNotConfiguredError();
  }
  const google = createGoogleGenerativeAI({
    baseURL: `${env.GOOGLE_GEMINI_BASE_URL.replace(/\/+$/, "")}/v1beta`,
    apiKey: env.GEMINI_API_KEY,
  });
  return google.embeddingModel(EMBEDDING_MODEL_ID);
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
