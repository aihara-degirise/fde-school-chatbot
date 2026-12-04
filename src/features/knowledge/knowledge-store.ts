import { createSupabaseServerClient } from "@/lib/supabase";
import type { KnowledgeChunk } from "./chunk";

/**
 * 社内資料のチャンクの保存先（Supabase pgvector）。サーバー専用。
 * テーブルの設計は docs/DATA_MODEL.md。正は knowledge/ の Markdown で、ここは写し。
 */

export type EmbeddedChunk = KnowledgeChunk & { embedding: number[] };
export type RetrievedChunk = KnowledgeChunk & { similarity: number };

/** pgvector の入力の形（"[0.1,0.2,...]"） */
const toVector = (embedding: number[]) => JSON.stringify(embedding);

/** チャンクを丸ごと入れ替える（1 つのトランザクション）。入った件数を返す */
export async function replaceAllChunks(chunks: EmbeddedChunk[]) {
  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase.rpc("replace_knowledge_chunks", {
    p_chunks: chunks.map((chunk) => ({
      id: chunk.id,
      doc_id: chunk.docId,
      doc_title: chunk.docTitle,
      anchor: chunk.anchor,
      heading: chunk.heading,
      content: chunk.content,
      effective_date: chunk.effectiveDate,
      embedding: chunk.embedding,
    })),
  });
  if (error) throw error;
  return data;
}

/** ID で条を読む（オントロジーで足す条。順は ids のとおり。無い ID は飛ばす） */
export async function getChunksByIds(ids: string[]): Promise<KnowledgeChunk[]> {
  if (ids.length === 0) return [];
  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase
    .from("knowledge_chunks")
    .select("id, doc_id, doc_title, anchor, heading, content, effective_date")
    .in("id", ids);
  if (error) throw error;
  const rows = new Map(data.map((row) => [row.id, row]));
  return ids.flatMap((id) => {
    const row = rows.get(id);
    return row
      ? [
          {
            id: row.id,
            docId: row.doc_id,
            docTitle: row.doc_title,
            anchor: row.anchor,
            heading: row.heading,
            content: row.content,
            effectiveDate: row.effective_date,
          },
        ]
      : [];
  });
}

/** 質問のベクトルに近い順に count 件返す */
export async function searchChunks(
  embedding: number[],
  count: number,
): Promise<RetrievedChunk[]> {
  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase.rpc("match_knowledge_chunks", {
    query_embedding: toVector(embedding),
    match_count: count,
  });
  if (error) throw error;
  return data.map((row) => ({
    id: row.id,
    docId: row.doc_id,
    docTitle: row.doc_title,
    anchor: row.anchor,
    heading: row.heading,
    content: row.content,
    effectiveDate: row.effective_date,
    similarity: row.similarity,
  }));
}
