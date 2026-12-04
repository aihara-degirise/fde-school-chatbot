import { type KnowledgeChunk, toCitation } from "./chunk";

type ContextChunk = Pick<
  KnowledgeChunk,
  "docTitle" | "heading" | "content" | "effectiveDate"
>;

/** 検索したチャンクを、プロンプトに入れる形にする（引用名を付ける） */
export const formatKnowledgeContext = (chunks: ContextChunk[]) =>
  chunks
    .map((chunk) => {
      const effective = chunk.effectiveDate
        ? `（施行日：${chunk.effectiveDate}）`
        : "";
      return `<資料 引用名="${toCitation(chunk)}">${effective}\n${chunk.content}\n</資料>`;
    })
    .join("\n\n");
