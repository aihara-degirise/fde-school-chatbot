import { expandWithOntology, selectSeeds } from "@/features/ontology/expand";
import { getOntology } from "@/features/ontology/graph";
import type { KnowledgeChunk } from "./chunk";
import { embedQuery } from "./embedding";
import {
  getChunksByIds,
  type RetrievedChunk,
  searchChunks,
} from "./knowledge-store";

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

/** プロンプトに入れる条。ベクトル検索で取った条は similarity、オントロジーで足した条は via（理由）を持つ */
export type ContextChunk = KnowledgeChunk & {
  similarity: number | null;
  via: string | null;
};

/** プロンプトに入れる事実（グラフから組み立てた 1 文と、根拠の条とその引用名） */
export type ContextFact = {
  text: string;
  sources: string[];
  citations: string[];
};

export type KnowledgeContext = { chunks: ContextChunk[]; facts: ContextFact[] };

/**
 * オントロジーで広げた検索（ADR-0007）。ベクトル検索（旧版は今の版の同じ条にそろえて上位 count 件）の後に、
 * グラフで旧版を今の版に差し替え、参照・定義・適用範囲の条と、組織・決裁権限の事実を足す。
 */
export async function retrieveWithOntology(
  question: string,
  {
    count = RETRIEVAL_COUNT,
    abortSignal,
  }: { count?: number; abortSignal?: AbortSignal } = {},
): Promise<KnowledgeContext> {
  const ontology = getOntology();
  const embedding = await embedQuery(question, abortSignal);
  // 旧版を今の版に差し替えて重複が出ても count 件残るよう、多めに取る
  const retrieved = await searchChunks(
    embedding,
    Math.max(count, SEARCH_LIMIT),
  );
  const expansion = expandWithOntology(
    question,
    selectSeeds(
      retrieved.map((chunk) => chunk.id),
      count,
      ontology,
    ),
    ontology,
  );
  const byId = new Map(retrieved.map((chunk) => [chunk.id, chunk]));
  const missing = [
    ...expansion.seeds.filter((id) => !byId.has(id)),
    ...expansion.added.map((a) => a.id),
  ];
  const fetched = new Map(
    (await getChunksByIds(missing)).map((chunk) => [chunk.id, chunk]),
  );

  const chunks: ContextChunk[] = [
    ...expansion.seeds.map((id) => {
      const hit = byId.get(id);
      if (hit) return { ...hit, via: null };
      const chunk = fetched.get(id);
      return chunk ? { ...chunk, similarity: null, via: "旧版の今の版" } : null;
    }),
    ...expansion.added.map((a) => {
      const chunk = fetched.get(a.id);
      return chunk ? { ...chunk, similarity: null, via: a.reason } : null;
    }),
  ].filter((chunk) => chunk !== null);

  return {
    chunks,
    facts: expansion.facts.map((fact) => ({
      ...fact,
      citations: fact.sources.map(ontology.citation),
    })),
  };
}
