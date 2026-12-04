import { embedQuery } from "./embedding";
import { type RetrievedChunk, searchChunks } from "./knowledge-store";

/** プロンプトに入れるチャンクの数（素朴な RAG：上位をそのまま使う） */
export const RETRIEVAL_COUNT = 5;

/** チャットで検索を待つ上限（超えたら資料なしで答える） */
export const RETRIEVAL_TIMEOUT_MS = 5000;

/** 質問に近い社内資料のチャンクを返す（素朴な RAG：質問をそのまま埋め込んで近い順に取る） */
export async function retrieveKnowledge(
  question: string,
  {
    count = RETRIEVAL_COUNT,
    abortSignal,
  }: { count?: number; abortSignal?: AbortSignal } = {},
): Promise<RetrievedChunk[]> {
  const embedding = await embedQuery(question, abortSignal);
  return searchChunks(embedding, count);
}
