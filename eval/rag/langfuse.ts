import type { EvalResult, Question, Verdict } from "./types";

/** Langfuse のデータセットの名前（質問集 eval/rag/questions.json の写し。ADR-0016） */
export const LANGFUSE_DATASET_NAME = "rag-questions";

/** AI 採点の判定を数にしたもの（Langfuse で平均を見比べられるように） */
export const VERDICT_SCORES: Record<Verdict, number> = {
  correct: 1,
  partial: 0.5,
  incorrect: 0,
};

/** Langfuse に付けるスコアの名前（eval/README.md の「測っているもの」と対応する） */
export const SCORE_NAMES = {
  retrievalHit: "retrieval_hit",
  retrievalRecall: "retrieval_recall",
  phrases: "answer_phrases",
  cited: "answer_cited",
  escalated: "answer_escalated",
  judge: "judge",
} as const;

type Score = {
  name: string;
  value: number;
  dataType: "NUMERIC" | "BOOLEAN";
  comment?: string;
};

/** 質問集の 1 問を、Langfuse のデータセットの 1 件にする（正は questions.json。Langfuse は写し） */
export function toDatasetItem(q: Question) {
  return {
    id: q.id,
    input: q.question,
    expectedOutput: q.expected_answer,
    metadata: {
      category: q.category,
      answerable: q.answerable,
      must_include: q.must_include,
      sources: q.sources,
      escalate_to: q.escalate_to,
    },
  };
}

/** Langfuse に出力として残すもの：回答。検索だけの評価（回答なし）では、取り出した条の id */
export function toOutput(result: EvalResult): string | string[] | null {
  if (result.answer !== null) return result.answer;
  return result.retrieved.length > 0
    ? result.retrieved.map((chunk) => chunk.id)
    : null;
}

/**
 * 1 問の結果を Langfuse のスコアにする。対象外・測れなかった指標（null）は付けない
 * （0 として付けると平均が下がる。eval/results の集計でも分母から外している）。
 */
export function toScores(result: EvalResult): Score[] {
  const boolean = (name: string, value: boolean | null): Score[] =>
    value === null ? [] : [{ name, value: value ? 1 : 0, dataType: "BOOLEAN" }];
  return [
    ...boolean(SCORE_NAMES.retrievalHit, result.retrievalHit),
    ...(result.retrievalRecall === null
      ? []
      : [
          {
            name: SCORE_NAMES.retrievalRecall,
            value: result.retrievalRecall,
            dataType: "NUMERIC" as const,
          },
        ]),
    ...boolean(SCORE_NAMES.phrases, result.phrasesPassed),
    ...boolean(SCORE_NAMES.cited, result.cited),
    ...boolean(SCORE_NAMES.escalated, result.escalated),
    ...(result.judge === null
      ? []
      : [
          {
            name: SCORE_NAMES.judge,
            value: VERDICT_SCORES[result.judge.verdict],
            dataType: "NUMERIC" as const,
            comment: `${result.judge.verdict}：${result.judge.reason}`,
          },
        ]),
  ];
}
