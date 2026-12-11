// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  SCORE_NAMES,
  toDatasetItem,
  toOutput,
  toScores,
  VERDICT_SCORES,
} from "./langfuse";
import type { EvalResult, Question } from "./types";

const question: Question = {
  id: "Q001",
  category: "single_fact",
  question: "有給は何日ですか",
  answerable: true,
  expected_answer: "20 日",
  must_include: ["20"],
  sources: ["REG-HR-001#7"],
  escalate_to: null,
};

const result = (overrides: Partial<EvalResult> = {}): EvalResult => ({
  id: "Q001",
  category: "single_fact",
  question: "有給は何日ですか",
  sources: ["REG-HR-001#7"],
  retrieved: [{ id: "REG-HR-001#7", similarity: 0.8, via: null }],
  facts: [],
  contextChars: 100,
  retrievalHit: true,
  retrievalRecall: 1,
  answer: "20 日です",
  answeredBy: "gemini-4-hydrogen",
  missingPhrases: [],
  phrasesPassed: true,
  escalated: null,
  cited: true,
  judge: { verdict: "correct", reason: "要点を満たす" },
  ...overrides,
});

describe("toDatasetItem", () => {
  it("質問を入力、想定する回答を期待する出力にし、採点に使う項目をメタデータに入れる", () => {
    expect(toDatasetItem(question)).toEqual({
      id: "Q001",
      input: "有給は何日ですか",
      expectedOutput: "20 日",
      metadata: {
        category: "single_fact",
        answerable: true,
        must_include: ["20"],
        sources: ["REG-HR-001#7"],
        escalate_to: null,
      },
    });
  });
});

describe("toOutput", () => {
  it("回答があれば回答を出力にする", () => {
    expect(toOutput(result())).toBe("20 日です");
  });

  it("検索だけの評価では、取り出した条の id を出力にする", () => {
    expect(toOutput(result({ answer: null }))).toEqual(["REG-HR-001#7"]);
  });

  it("回答も条も無ければ null", () => {
    expect(toOutput(result({ answer: null, retrieved: [] }))).toBeNull();
  });
});

describe("toScores", () => {
  it("測れた指標を、真偽は 1 / 0、AI 採点は 1 / 0.5 / 0 のスコアにする", () => {
    const scores = toScores(
      result({
        retrievalRecall: 0.5,
        phrasesPassed: false,
        judge: { verdict: "partial", reason: "期限が無い" },
      }),
    );
    expect(scores).toEqual([
      { name: SCORE_NAMES.retrievalHit, value: 1, dataType: "BOOLEAN" },
      { name: SCORE_NAMES.retrievalRecall, value: 0.5, dataType: "NUMERIC" },
      { name: SCORE_NAMES.phrases, value: 0, dataType: "BOOLEAN" },
      { name: SCORE_NAMES.cited, value: 1, dataType: "BOOLEAN" },
      {
        name: SCORE_NAMES.judge,
        value: VERDICT_SCORES.partial,
        dataType: "NUMERIC",
        comment: "partial：期限が無い",
      },
    ]);
  });

  it("対象外・測れなかった指標（null）はスコアを付けない（0 にして平均を下げない）", () => {
    const scores = toScores(
      result({
        retrievalHit: null,
        retrievalRecall: null,
        answer: null,
        phrasesPassed: null,
        cited: null,
        escalated: null,
        judge: null,
      }),
    );
    expect(scores).toEqual([]);
  });

  it("担当の案内は、案内先のある問いにだけ付く", () => {
    const names = toScores(result({ escalated: false })).map((s) => s.name);
    expect(names).toContain(SCORE_NAMES.escalated);
  });
});
