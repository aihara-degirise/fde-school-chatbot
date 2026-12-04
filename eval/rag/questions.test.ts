// @vitest-environment node
// 評価用の質問集（questions.json）が壊れていないか、根拠が knowledge/ の実在する条・FAQ項目を指しているかを確かめる。
// RAG の回答の良し悪しはここでは測らない（AI を呼ばない）。
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";

const ROOT = join(import.meta.dirname, "..", "..");
const KNOWLEDGE_DIR = join(ROOT, "knowledge");

const CATEGORIES = [
  "single_fact",
  "condition",
  "exception",
  "cross_document",
  "definition",
  "outdated_premise",
  "not_in_corpus",
  "applicability",
  "ambiguous",
  "out_of_scope",
  // 関係をたどらないと答えにくい問い（オントロジーとの比較用。eval/README.md）
  "multi_hop",
  "role_resolution",
  "version_conflict",
  "aggregation",
  "conditional_chain",
  "conflict_detection",
] as const;

const questionSchema = z.strictObject({
  id: z.string().regex(/^Q\d{3}$/),
  category: z.enum(CATEGORIES),
  question: z.string().min(1),
  answerable: z.boolean(),
  expected_answer: z.string().min(1),
  must_include: z.array(z.string().min(1)),
  sources: z.array(z.string().regex(/^[A-Z]+(-[A-Z]+)?-\d{3}#[\w-]+$/)),
  escalate_to: z.string().min(1).nullable(),
  note: z.string().min(1).nullable(),
});

const fileSchema = z.strictObject({
  questions: z.array(questionSchema).min(1),
});

const questions = fileSchema.parse(
  JSON.parse(readFileSync(join(import.meta.dirname, "questions.json"), "utf8")),
).questions;

const listMarkdown = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return listMarkdown(path);
    return name.endsWith(".md") && name !== "README.md" ? [path] : [];
  });

/** 文書ID → その文書の見出しの番号（「第5条」→ "5"、「IT-01」→ "IT-01"） */
const anchorsByDocId = new Map<string, Set<string>>(
  listMarkdown(KNOWLEDGE_DIR).map((path) => {
    const text = readFileSync(path, "utf8");
    const docId = text.match(/^id:\s*(\S+)\s*$/m)?.[1];
    if (!docId) throw new Error(`frontmatter に id が無い：${path}`);
    const anchors = [
      ...text.matchAll(/^### (?:第(\d+)条（|([A-Z]+-\d+) )/gm),
    ].map((m) => m[1] ?? m[2]);
    return [docId, new Set(anchors)];
  }),
);

describe("評価用の質問集", () => {
  it("ID が Q001 からの連番で重複しない", () => {
    expect(questions.map((q) => q.id)).toEqual(
      questions.map((_, i) => `Q${String(i + 1).padStart(3, "0")}`),
    );
  });

  it.each(questions)("$id の根拠が knowledge/ に実在する", ({ sources }) => {
    for (const source of sources) {
      const [docId, anchor] = source.split("#");
      expect(anchorsByDocId.has(docId), `文書 ${docId} が無い`).toBe(true);
      expect(
        anchorsByDocId.get(docId)?.has(anchor),
        `${docId} に ${anchor} が無い`,
      ).toBe(true);
    }
  });

  it.each(questions)("$id の must_include が想定回答に含まれる", (q) => {
    for (const phrase of q.must_include) {
      expect(q.expected_answer).toContain(phrase);
    }
  });

  it.each(questions.filter((q) => q.answerable))(
    "$id（答えられる質問）は根拠と採点用の語句を持つ",
    (q) => {
      expect(q.sources.length).toBeGreaterThan(0);
      expect(q.must_include.length).toBeGreaterThan(0);
    },
  );

  it.each(
    questions.filter((q) => !q.answerable && q.category !== "out_of_scope"),
  )("$id（資料で答えられない質問）は案内先を持つ", (q) => {
    expect(q.escalate_to).not.toBeNull();
  });

  it.each(questions)("$id の根拠に廃止した旧版（OLD-）を使わない", (q) => {
    for (const source of q.sources) {
      expect(source.startsWith("OLD-"), source).toBe(false);
    }
  });

  it("すべての分類の質問がある", () => {
    expect(new Set(questions.map((q) => q.category))).toEqual(
      new Set(CATEGORIES),
    );
  });
});
