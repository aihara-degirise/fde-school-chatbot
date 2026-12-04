import { type KnowledgeChunk, toCitation } from "./chunk";

type ContextChunk = Pick<
  KnowledgeChunk,
  "docTitle" | "heading" | "content" | "effectiveDate"
>;

type ContextFact = { text: string; citations: string[] };

/** オントロジーから組み立てた事実（根拠の引用名を〔〕で添える） */
const formatFacts = (facts: ContextFact[]) =>
  facts.length === 0
    ? []
    : [
        `<事実 説明="社内資料の表（組織・決裁権限など）から組み立てたもの。〔〕内は根拠の引用名">\n${facts
          .map((fact) => `- ${fact.text}〔${fact.citations.join("、")}〕`)
          .join("\n")}\n</事実>`,
      ];

/** 検索したチャンクに引用名と施行日を付ける */
const formatChunks = (chunks: ContextChunk[]) =>
  chunks.map((chunk) => {
    const effective = chunk.effectiveDate
      ? `（施行日：${chunk.effectiveDate}）`
      : "";
    return `<資料 引用名="${toCitation(chunk)}">${effective}\n${chunk.content}\n</資料>`;
  });

/** 検索したチャンク（とオントロジーの事実）を、プロンプトに入れる形にする（引用名を付ける） */
export const formatKnowledgeContext = (
  chunks: ContextChunk[],
  facts: ContextFact[] = [],
) => [...formatFacts(facts), ...formatChunks(chunks)].join("\n\n");
