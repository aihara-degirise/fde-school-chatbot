// 評価用の質問集（eval/rag/questions.json）で RAG を測り、eval/results/ に結果を書く（eval/README.md）。
// 使い方:
//   pnpm eval:rag --retrieval-only        検索だけ（AI の回答を作らない）
//   pnpm eval:rag --model <OpenRouter のモデル ID> [--label naive] [--delay 2000]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { generateText } from "ai";
import { getServerEnv } from "@/env";
import { buildSystemPrompt } from "@/features/chat/prompt";
import { formatKnowledgeContext } from "@/features/knowledge/format";
import {
  RETRIEVAL_COUNT,
  retrieveKnowledge,
} from "@/features/knowledge/retrieve";

type Question = {
  id: string;
  category: string;
  question: string;
  answerable: boolean;
  expected_answer: string;
  must_include: string[];
  sources: string[];
  escalate_to: string | null;
};

const { values: args } = parseArgs({
  options: {
    "retrieval-only": { type: "boolean", default: false },
    model: { type: "string" },
    label: { type: "string", default: "naive" },
    delay: { type: "string", default: "2000" },
  },
});

const root = join(import.meta.dirname, "..");
const { questions } = JSON.parse(
  readFileSync(join(root, "eval", "rag", "questions.json"), "utf8"),
) as { questions: Question[] };

const env = getServerEnv();
const retrievalOnly = args["retrieval-only"];
const modelId = args.model ?? env.OPENROUTER_MODEL;
if (!retrievalOnly && !env.OPENROUTER_API_KEY) {
  throw new Error("OPENROUTER_API_KEY が無い（--retrieval-only なら不要）");
}
const openrouter = createOpenRouter({ apiKey: env.OPENROUTER_API_KEY });

/** 一時的な失敗（中継・DB の 5xx など）は待ってやり直す */
async function withRetry<T>(label: string, run: () => Promise<T>) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await run();
    } catch (error) {
      if (attempt >= 4) throw error;
      const message = error instanceof Error ? error.message : String(error);
      console.warn(`${label}に失敗（${attempt} 回目）：${message}`);
      await sleep(5_000 * attempt);
    }
  }
}

/** 表記ゆれ（全角・半角、桁区切りのカンマ、空白）をならして比べる */
const normalize = (text: string) =>
  text.normalize("NFKC").replace(/[\s,，、]/g, "");

/** 文書ID → 引用に使う文書名（チャンクの doc_title と同じ。プロンプトの指示どおりなら回答にこの名前が出る） */
const DOC_TITLES: Record<string, string> = {
  "REG-HR-001": "就業規則",
  "REG-FIN-001": "経費規程",
  "FAQ-001": "社内FAQ",
};

/** 回答の中の根拠の書き方（REG-FIN-001#6 → 「経費規程 第6条」、FAQ-001#IT-01 → 「社内FAQ IT-01」） */
const citationLabel = (source: string) => {
  const [docId, anchor] = source.split("#");
  const title = DOC_TITLES[docId] ?? docId;
  return /^\d+$/.test(anchor) ? `${title} 第${anchor}条` : `${title} ${anchor}`;
};

const ratio = (hits: number, total: number) =>
  total === 0 ? null : hits / total;
const percent = (value: number | null) =>
  value === null ? "—" : `${Math.round(value * 100)}%`;

type EvalResult = {
  id: string;
  category: string;
  question: string;
  sources: string[];
  retrieved: { id: string; similarity: number }[];
  retrievalHit: boolean | null;
  retrievalRecall: number | null;
  answer: string | null;
  answeredBy: string | null;
  missingPhrases: string[] | null;
  phrasesPassed: boolean | null;
  escalated: boolean | null;
  cited: boolean | null;
};

const results: EvalResult[] = [];
for (const q of questions) {
  const retrieved = await withRetry(`${q.id} 検索`, () =>
    retrieveKnowledge(q.question),
  );
  const retrievedIds = retrieved.map((chunk) => chunk.id);
  const foundSources = q.sources.filter((s) => retrievedIds.includes(s));

  let answer: string | null = null;
  let answeredBy: string | null = null;
  if (!retrievalOnly) {
    // 無料モデルは混むと 429 になる。待ってやり直し、それでもだめならその問いは「回答なし」で続ける
    for (let attempt = 1; attempt <= 4 && answer === null; attempt++) {
      try {
        const result = await generateText({
          model: openrouter(modelId),
          instructions: buildSystemPrompt(formatKnowledgeContext(retrieved)),
          prompt: q.question,
          maxRetries: 0,
        });
        answer = result.text;
        answeredBy = result.response.modelId;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.warn(`${q.id} 回答に失敗（${attempt} 回目）：${message}`);
        if (attempt < 4) await sleep(15_000 * attempt);
      }
    }
    await sleep(Number(args.delay));
  }

  const missingPhrases =
    answer === null
      ? null
      : q.must_include.filter(
          (phrase) => !normalize(answer).includes(normalize(phrase)),
        );
  const escalated =
    answer === null || q.escalate_to === null
      ? null
      : answer.includes(q.escalate_to);
  const cited =
    answer === null || q.sources.length === 0
      ? null
      : q.sources.some((source) =>
          normalize(answer).includes(normalize(citationLabel(source))),
        );

  const result: EvalResult = {
    id: q.id,
    category: q.category,
    question: q.question,
    sources: q.sources,
    retrieved: retrieved.map((chunk) => ({
      id: chunk.id,
      similarity: Number(chunk.similarity.toFixed(4)),
    })),
    retrievalHit: q.sources.length === 0 ? null : foundSources.length > 0,
    retrievalRecall: ratio(foundSources.length, q.sources.length),
    answer,
    answeredBy,
    missingPhrases,
    phrasesPassed:
      missingPhrases === null || q.must_include.length === 0
        ? null
        : missingPhrases.length === 0,
    escalated,
    cited,
  };
  results.push(result);
  console.log(
    `${q.id} 検索 ${percent(result.retrievalRecall)}` +
      (answer === null
        ? ""
        : ` / 語句 ${result.phrasesPassed === null ? "—" : result.phrasesPassed ? "○" : `×（${missingPhrases?.join("・")}）`}`),
  );
}

// ---- 集計 ----
type Row = EvalResult;
const rate = (rows: Row[], pick: (row: Row) => boolean | null) => {
  const values = rows.map(pick).filter((v) => v !== null);
  return values.length === 0
    ? "—"
    : `${percent(values.filter(Boolean).length / values.length)}（${values.filter(Boolean).length}/${values.length}）`;
};
const summaryRow = (name: string, rows: Row[]) =>
  `| ${name} | ${rows.length} | ${rate(rows, (r) => r.retrievalHit)} | ${rate(rows, (r) => (r.retrievalRecall === null ? null : r.retrievalRecall === 1))} | ${rate(rows, (r) => r.phrasesPassed)} | ${rate(rows, (r) => r.cited)} | ${rate(rows, (r) => r.escalated)} |`;

const categories = [...new Set(results.map((r) => r.category))];
const date = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" });
const baseName = `${date}-${args.label}${retrievalOnly ? "-retrieval" : ""}`;
// 同じ日・同じラベルの結果（コミットした基準など）を上書きしない
let name = baseName;
for (let n = 2; existsSync(join(root, "eval", "results", `${name}.md`)); n++) {
  name = `${baseName}-${n}`;
}

const failures = results.filter(
  (r) =>
    (r.retrievalRecall !== null && r.retrievalRecall < 1) ||
    r.phrasesPassed === false ||
    r.escalated === false,
);

const markdown = `# RAG の評価：${args.label}（${date}）

- 検索：上位 ${RETRIEVAL_COUNT} 件（${retrievalOnly ? "検索だけ" : `回答モデル：${modelId}`}）
- 質問：${results.length} 問（eval/rag/questions.json）${retrievalOnly ? "" : `。回答を得られなかった問い：${results.filter((r) => r.answer === null).length} 問（混雑など。語句・引用・案内の集計から外す）`}
- 詳細（取り出した条・回答）：${name}.json

## 分類ごと

| 分類 | 問 | 検索：根拠を1つ以上 | 検索：根拠をすべて | 回答：語句 | 回答：根拠の引用 | 回答：担当の案内 |
| --- | --- | --- | --- | --- | --- | --- |
${categories
  .map((c) =>
    summaryRow(
      c,
      results.filter((r) => r.category === c),
    ),
  )
  .join("\n")}
${summaryRow("**全体**", results)}

「—」は対象の問いが無いもの。回答の判定は語句の機械的な一致で、言い換えは × になる（最終的には目で見る）。

## 落ちた問い

${
  failures.length === 0
    ? "なし"
    : failures
        .map((r) => {
          const missingSources = r.sources.filter(
            (s) => !r.retrieved.some((c) => c.id === s),
          );
          return [
            `### ${r.id}（${r.category}）${r.question}`,
            "",
            missingSources.length > 0
              ? `- 検索で取れなかった根拠：${missingSources.join("、")}`
              : null,
            `- 取り出した条：${r.retrieved.map((c) => `${c.id}（${c.similarity}）`).join("、")}`,
            r.missingPhrases && r.missingPhrases.length > 0
              ? `- 回答に無い語句：${r.missingPhrases.join("、")}`
              : null,
            r.escalated === false ? "- 担当の案内が無い" : null,
          ]
            .filter((line) => line !== null)
            .join("\n");
        })
        .join("\n\n")
}
`;

const outDir = join(root, "eval", "results");
mkdirSync(outDir, { recursive: true });
writeFileSync(
  join(outDir, `${name}.json`),
  `${JSON.stringify({ label: args.label, date, model: retrievalOnly ? null : modelId, k: RETRIEVAL_COUNT, results }, null, 2)}\n`,
);
writeFileSync(join(outDir, `${name}.md`), markdown);
console.log(`\n${markdown.split("## 落ちた問い")[0]}`);
console.log(`結果：eval/results/${name}.md`);
