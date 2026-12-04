import { embedQuery } from "./embedding";
import { type RetrievedChunk, searchChunks } from "./knowledge-store";

/** プロンプトに入れるチャンクの数（素朴な RAG：上位をそのまま使う） */
export const RETRIEVAL_COUNT = 5;

/** チャットで検索を待つ上限（超えたら資料なしで答える） */
export const RETRIEVAL_TIMEOUT_MS = 5000;

/**
 * 旧版を除くときに DB から取る件数（match_knowledge_chunks の上限）。
 * 旧版のチャンクが上位に並んでも、残りから count 件を取れるだけ多めに取る。
 */
const SEARCH_LIMIT = 20;

/** 廃止した旧版の文書か（knowledge/archive/。文書ID が OLD- で始まる。knowledge/README.md） */
export const isSuperseded = (chunk: Pick<RetrievedChunk, "docId">) =>
  chunk.docId.startsWith("OLD-");

/**
 * 質問に近い社内資料のチャンクを返す（素朴な RAG：質問をそのまま埋め込んで近い順に取る）。
 * 既定では廃止した旧版を除く（チャットが古い規程で答えないように）。
 * 評価で素朴な RAG の基準を測るときだけ includeSuperseded: true で旧版も含める。
 */
export async function retrieveKnowledge(
  question: string,
  {
    count = RETRIEVAL_COUNT,
    abortSignal,
    includeSuperseded = false,
  }: {
    count?: number;
    abortSignal?: AbortSignal;
    includeSuperseded?: boolean;
  } = {},
): Promise<RetrievedChunk[]> {
  const embedding = await embedQuery(question, abortSignal);
  if (includeSuperseded) return searchChunks(embedding, count);
  const chunks = await searchChunks(embedding, Math.max(count, SEARCH_LIMIT));
  return chunks.filter((chunk) => !isSuperseded(chunk)).slice(0, count);
}
