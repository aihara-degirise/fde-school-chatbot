// 社内資料（knowledge/）をチャンクに分けて埋め込み、Supabase の knowledge_chunks を丸ごと入れ替える。
// 使い方: pnpm rag:ingest   （.env.local の GOOGLE_GEMINI_BASE_URL・GEMINI_API_KEY・SUPABASE_* を使う）
import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { chunkDocument } from "@/features/knowledge/chunk";
import {
  EMBEDDING_DIMENSIONS,
  EMBEDDING_MODEL_ID,
  embedDocuments,
} from "@/features/knowledge/embedding";
import { listKnowledgeFiles } from "@/features/knowledge/files";
import { replaceAllChunks } from "@/features/knowledge/knowledge-store";

const root = join(import.meta.dirname, "..");
const files = listKnowledgeFiles(join(root, "knowledge"));

const chunks = files.flatMap((path) => {
  const fileChunks = chunkDocument(readFileSync(path, "utf8"));
  console.log(`${relative(root, path)}: ${fileChunks.length} チャンク`);
  return fileChunks;
});

console.log(
  `${EMBEDDING_MODEL_ID} で ${chunks.length} チャンクを埋め込みます…`,
);
const embeddings = await embedDocuments(chunks.map((chunk) => chunk.content));
const wrong = embeddings.find((e) => e.length !== EMBEDDING_DIMENSIONS);
if (wrong) {
  throw new Error(
    `埋め込みの次元が ${wrong.length}（${EMBEDDING_DIMENSIONS} のはず）`,
  );
}

const count = await replaceAllChunks(
  chunks.map((chunk, i) => ({ ...chunk, embedding: embeddings[i] })),
);
console.log(`knowledge_chunks を ${count} 件で入れ替えました`);
