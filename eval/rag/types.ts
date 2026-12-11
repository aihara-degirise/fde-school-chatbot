/** 評価用の質問集（eval/rag/questions.json）の 1 問。キーの意味は eval/README.md */
export type Question = {
  id: string;
  category: string;
  question: string;
  answerable: boolean;
  expected_answer: string;
  must_include: string[];
  sources: string[];
  escalate_to: string | null;
};

export const VERDICTS = ["correct", "partial", "incorrect"] as const;
/** AI 採点の判定 */
export type Verdict = (typeof VERDICTS)[number];

/** 1 問を評価した結果（eval/results/*.json の results の 1 件） */
export type EvalResult = {
  id: string;
  category: string;
  question: string;
  sources: string[];
  retrieved: { id: string; similarity: number | null; via: string | null }[];
  facts: { text: string; sources: string[] }[];
  /** プロンプトに入れた資料（条と事実）の文字数 */
  contextChars: number;
  retrievalHit: boolean | null;
  retrievalRecall: number | null;
  answer: string | null;
  answeredBy: string | null;
  missingPhrases: string[] | null;
  phrasesPassed: boolean | null;
  escalated: boolean | null;
  cited: boolean | null;
  judge: { verdict: Verdict; reason: string } | null;
};
