// 評価用の質問集（eval/rag/questions.json）で RAG を測り、eval/results/ に結果を書く（eval/README.md）。
// 使い方:
//   pnpm eval:rag --retrieval-only        検索だけ（AI の回答を作らない）
//   pnpm eval:rag [--model <Gemini のモデル ID>] [--label naive] [--delay 500]
//                 [--judge-model <Gemini のモデル ID>] [--no-judge]
//                 [--retriever naive|ontology] [--count 5]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import { generateText, Output } from "ai";
import { z } from "zod";
import { getServerEnv } from "@/env";
import { getChatModel } from "@/features/chat/model";
import { buildSystemPrompt } from "@/features/chat/prompt";
import { chunkDocument } from "@/features/knowledge/chunk";
import { listKnowledgeFiles } from "@/features/knowledge/files";
import { formatKnowledgeContext } from "@/features/knowledge/format";
import {
  type KnowledgeContext,
  RETRIEVAL_COUNT,
  retrieveKnowledge,
  retrieveWithOntology,
} from "@/features/knowledge/retrieve";
import {
  LANGFUSE_DATASET_NAME,
  toDatasetItem,
  toOutput,
  toScores,
} from "../eval/rag/langfuse";
import {
  type EvalResult,
  type Question,
  VERDICTS,
  type Verdict,
} from "../eval/rag/types";

const { values: args } = parseArgs({
  options: {
    "retrieval-only": { type: "boolean", default: false },
    model: { type: "string" },
    label: { type: "string", default: "naive" },
    delay: { type: "string", default: "500" },
    "judge-model": { type: "string" },
    "no-judge": { type: "boolean", default: false },
    retriever: { type: "string", default: "naive" },
    count: { type: "string", default: String(RETRIEVAL_COUNT) },
    // 結果を Langfuse のデータセットの実行としても送る（ADR-0016。eval/README.md）
    langfuse: { type: "boolean", default: false },
    // 一部の問いだけを試す（カンマ区切りの ID。例：Q001,Q034）。基準にする結果には使わない
    only: { type: "string" },
  },
});

const RETRIEVERS = ["naive", "ontology"] as const;
type Retriever = (typeof RETRIEVERS)[number];
const retriever = args.retriever as Retriever;
if (!RETRIEVERS.includes(retriever)) {
  throw new Error(`--retriever は ${RETRIEVERS.join(" / ")} のどれか`);
}
const count = Number(args.count);
if (!Number.isInteger(count) || count < 1 || count > 20) {
  throw new Error("--count は 1〜20");
}

/** 検索して、プロンプトに入れる条と事実を返す */
const retrieve = async (question: string): Promise<KnowledgeContext> => {
  if (retriever === "ontology")
    return retrieveWithOntology(question, { count });
  // 素朴な RAG の基準は旧版も区別せずに検索する（版を見分けられるかを測るため。チャットは旧版を除く）
  const chunks = await retrieveKnowledge(question, {
    count,
    includeSuperseded: true,
  });
  return { chunks: chunks.map((c) => ({ ...c, via: null })), facts: [] };
};

const root = join(import.meta.dirname, "..");
const { questions: allQuestions } = JSON.parse(
  readFileSync(join(root, "eval", "rag", "questions.json"), "utf8"),
) as { questions: Question[] };
const onlyIds = args.only?.split(",").map((id) => id.trim());
const unknownIds = onlyIds?.filter(
  (id) => !allQuestions.some((q) => q.id === id),
);
if (unknownIds && unknownIds.length > 0) {
  throw new Error(`--only に質問集に無い ID がある：${unknownIds.join("、")}`);
}
const questions = onlyIds
  ? allQuestions.filter((q) => onlyIds.includes(q.id))
  : allQuestions;

const env = getServerEnv();
const retrievalOnly = args["retrieval-only"];
const modelId = args.model ?? env.GEMINI_CHAT_MODEL;
// 本番のチャット（route.ts）と同じモデル・同じ設定で答えさせる
const chat = getChatModel(modelId);
const judgeEnabled = !retrievalOnly && !args["no-judge"];
const judgeModelId = args["judge-model"] ?? env.GEMINI_CHAT_MODEL;
// 採点は速さより正確さを優先する
const judge = getChatModel(judgeModelId, { thinkingLevel: "medium" });

/** この ID から後ろは、関係をたどらないと答えにくい問い（2026-12-04 に追加。eval/README.md） */
const HARDER_FROM = "Q034";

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

/** 文書ID → 引用に使う文書名（チャンクの docTitle と同じ。プロンプトの指示どおりなら回答にこの名前が出る） */
const DOC_TITLES: Record<string, string> = Object.fromEntries(
  listKnowledgeFiles(join(root, "knowledge"))
    .flatMap((path) => chunkDocument(readFileSync(path, "utf8")).slice(0, 1))
    .map((chunk) => [chunk.docId, chunk.docTitle]),
);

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

const VERDICT_LABELS: Record<Verdict, string> = {
  correct: "正解",
  partial: "一部正解",
  incorrect: "不正解",
};

const JUDGE_INSTRUCTIONS = `あなたは社内ヘルプチャットの回答を採点する担当者です。
質問・模範解答・採点する回答を読み、回答が模範解答の要点を満たしているかを判定します。

判定の基準：
- correct（正解）：模範解答の要点（数値・期限・承認者・可否・条件など）をすべて含み、模範解答と矛盾する内容が無い
- partial（一部正解）：誤った内容は無いが、模範解答の要点の一部が欠けている
- incorrect（不正解）：模範解答と矛盾する値・結論がある、または要点をほとんど含まない

注意：
- 要点とは、質問への結論と、その結論に欠かせない値・条件（金額・期限・承認者・可否など）のこと。模範解答のうち、結論を導く途中の説明（「副部長は部長職以上にあたる」など）や、質問が直接求めていない補足（申請に使うシステム名など）は要点に含めない
- 言い換え・表記ゆれ・追加の説明・根拠の書き方は減点しない。模範解答に無い内容は、模範解答と矛盾する場合だけ減点する
- 「資料で答えられない質問」では、値を作らずに資料に無いことを伝え、案内先に確認するよう案内していれば正解とする
- 理由は日本語で1〜2文。足りない要点や誤った値を具体的に書く`;

const judgeSchema = z.object({
  verdict: z.enum(VERDICTS),
  reason: z.string(),
});

/** AI が回答を模範解答と比べて採点する。失敗したら null（集計から外す） */
async function judgeAnswer(q: Question, answer: string) {
  const prompt = [
    `# 質問\n${q.question}`,
    `# 模範解答\n${q.expected_answer}`,
    q.answerable
      ? null
      : `# 資料で答えられない質問\n案内先：${q.escalate_to ?? "なし（社内の手続きの質問ではない）"}`,
    `# 採点する回答\n${answer}`,
  ]
    .filter((part) => part !== null)
    .join("\n\n");
  try {
    return await withRetry(`${q.id} 採点`, async () => {
      const result = await generateText({
        model: judge.model,
        providerOptions: judge.providerOptions,
        instructions: JUDGE_INSTRUCTIONS,
        prompt,
        output: Output.object({ schema: judgeSchema }),
        maxRetries: 0,
      });
      return result.output;
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`${q.id} 採点をあきらめた：${message}`);
    return null;
  }
}

/** 1 問を評価する：検索 → 回答 → 機械的な判定 → AI 採点 */
async function evaluateQuestion(q: Question): Promise<EvalResult> {
  const context = await withRetry(`${q.id} 検索`, () => retrieve(q.question));
  const retrieved = context.chunks;
  const knowledge = formatKnowledgeContext(retrieved, context.facts);
  // 根拠は、プロンプトに入れた条か、事実の根拠として引用名を渡した条
  const contextIds = [
    ...retrieved.map((chunk) => chunk.id),
    ...context.facts.flatMap((fact) => fact.sources),
  ];
  const foundSources = q.sources.filter((s) => contextIds.includes(s));

  let answer: string | null = null;
  let answeredBy: string | null = null;
  if (!retrievalOnly) {
    // 混むと 429 になる。待ってやり直し、それでもだめならその問いは「回答なし」で続ける
    for (let attempt = 1; attempt <= 4 && answer === null; attempt++) {
      try {
        const result = await generateText({
          model: chat.model,
          providerOptions: chat.providerOptions,
          instructions: buildSystemPrompt(knowledge),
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
  const judged =
    answer !== null && judgeEnabled ? await judgeAnswer(q, answer) : null;

  const result: EvalResult = {
    id: q.id,
    category: q.category,
    question: q.question,
    sources: q.sources,
    retrieved: retrieved.map((chunk) => ({
      id: chunk.id,
      similarity:
        chunk.similarity === null ? null : Number(chunk.similarity.toFixed(4)),
      via: chunk.via,
    })),
    facts: context.facts.map(({ text, sources }) => ({ text, sources })),
    contextChars: knowledge.length,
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
    judge: judged,
  };
  console.log(
    `${q.id} 検索 ${percent(result.retrievalRecall)}` +
      (answer === null
        ? ""
        : ` / 語句 ${result.phrasesPassed === null ? "—" : result.phrasesPassed ? "○" : `×（${missingPhrases?.join("・")}）`}`) +
      (judged === null ? "" : ` / AI 採点 ${VERDICT_LABELS[judged.verdict]}`),
  );
  return result;
}

// 結果のファイル名（Langfuse の実行の名前にも使う）
const date = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" });
const baseName = `${date}-${args.label}${retrievalOnly ? "-retrieval" : ""}`;
// 同じ日・同じラベルの結果（コミットした基準など）を上書きしない
let name = baseName;
for (let n = 2; existsSync(join(root, "eval", "results", `${name}.md`)); n++) {
  name = `${baseName}-${n}`;
}

const results: EvalResult[] = [];
let langfuseRunUrl: string | undefined;
if (args.langfuse) {
  // 同じ評価を、Langfuse のデータセットの実行として記録しながら進める（結果のファイルは同じものを出す）
  const { runLangfuseExperiment } = await import("@/lib/langfuse/experiment");
  const questionById = new Map(questions.map((q) => [q.id, q]));
  const resultById = new Map<string, EvalResult>();
  let failure: { error: unknown } | undefined;
  langfuseRunUrl = await runLangfuseExperiment({
    datasetName: LANGFUSE_DATASET_NAME,
    datasetDescription:
      "RAG の評価用の質問集（eval/rag/questions.json の写し。直すときはリポジトリの側を直す）",
    // データセットには質問集のすべてを置き、実行するのは選んだ問いだけ
    items: allQuestions.map(toDatasetItem),
    onlyIds: onlyIds && questions.map((q) => q.id),
    name: args.label,
    runName: name,
    description: `pnpm eval:rag（${retriever}、上位 ${count} 件${retrievalOnly ? "、検索だけ" : ""}）`,
    metadata: {
      retriever,
      count,
      model: retrievalOnly ? null : modelId,
      judgeModel: judgeEnabled ? judgeModelId : null,
    },
    task: async (item) => {
      // Langfuse の実行は、失敗した件を飛ばして次へ進む。1 問でも失敗したら残りは流さない
      // （--langfuse なしと同じく、そこで止める。回答と採点の利用料を無駄にしない）
      if (failure) throw new Error("前の問いの失敗で中止した");
      const q = questionById.get(item.id);
      if (!q) throw new Error(`質問集に無い問い：${item.id}`);
      const result = await evaluateQuestion(q).catch((error: unknown) => {
        failure = { error };
        throw error;
      });
      resultById.set(q.id, result);
      results.push(result);
      return toOutput(result);
    },
    scores: (item) => {
      const result = resultById.get(item.id);
      return result ? toScores(result) : [];
    },
  });
  // 結果のファイルを欠けたまま出さない
  if (failure) throw (failure as { error: unknown }).error;
  if (results.length !== questions.length) {
    throw new Error(
      `評価できなかった問いがある（${results.length} / ${questions.length}）`,
    );
  }
} else {
  for (const q of questions) results.push(await evaluateQuestion(q));
}

// ---- 集計 ----
type Row = EvalResult;
const rate = (rows: Row[], pick: (row: Row) => boolean | null) => {
  const values = rows.map(pick).filter((v) => v !== null);
  return values.length === 0
    ? "—"
    : `${percent(values.filter(Boolean).length / values.length)}（${values.filter(Boolean).length}/${values.length}）`;
};
const verdictOf = (row: Row) => row.judge?.verdict ?? null;
const summaryRow = (name: string, rows: Row[]) =>
  `| ${name} | ${rows.length} | ${rate(rows, (r) => r.retrievalHit)} | ${rate(rows, (r) => (r.retrievalRecall === null ? null : r.retrievalRecall === 1))} | ${rate(rows, (r) => r.phrasesPassed)} | ${rate(rows, (r) => r.cited)} | ${rate(rows, (r) => r.escalated)} | ${rate(rows, (r) => (verdictOf(r) === null ? null : verdictOf(r) === "correct"))} | ${rate(rows, (r) => (verdictOf(r) === null ? null : verdictOf(r) !== "incorrect"))} |`;

const categories = [...new Set(results.map((r) => r.category))];
const failures = results.filter(
  (r) =>
    (r.retrievalRecall !== null && r.retrievalRecall < 1) ||
    r.phrasesPassed === false ||
    r.escalated === false ||
    (r.judge !== null && r.judge.verdict !== "correct"),
);
const original = results.filter((r) => r.id < HARDER_FROM);
const harder = results.filter((r) => r.id >= HARDER_FROM);

const markdown = `# RAG の評価：${args.label}（${date}）

- 検索：${retriever === "ontology" ? `上位 ${count} 件＋オントロジーで広げた条・事実（ADR-0007）` : `上位 ${count} 件`}（${retrievalOnly ? "検索だけ" : `回答モデル：${modelId}`}）
- プロンプトに入れた資料：平均 ${Math.round(results.reduce((sum, r) => sum + r.contextChars, 0) / results.length)} 文字、条は平均 ${(results.reduce((sum, r) => sum + r.retrieved.length, 0) / results.length).toFixed(1)} 件${retriever === "ontology" ? `、事実は平均 ${(results.reduce((sum, r) => sum + r.facts.length, 0) / results.length).toFixed(1)} 行` : ""}
- 質問：${results.length} 問（eval/rag/questions.json）${retrievalOnly ? "" : `。回答を得られなかった問い：${results.filter((r) => r.answer === null).length} 問（混雑など。語句・引用・案内の集計から外す）`}
- AI 採点：${judgeEnabled ? `${judgeModelId}（thinkingLevel: medium）。採点できなかった問い：${results.filter((r) => r.answer !== null && r.judge === null).length} 問` : "なし"}
- 詳細（取り出した条・回答・採点の理由）：${name}.json

## 分類ごと

| 分類 | 問 | 検索：根拠を1つ以上 | 検索：根拠をすべて | 回答：語句 | 回答：根拠の引用 | 回答：担当の案内 | AI 採点：正解 | AI 採点：正解＋一部 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
${categories
  .map((c) =>
    summaryRow(
      c,
      results.filter((r) => r.category === c),
    ),
  )
  .join("\n")}
${summaryRow(`元の問い（〜${original.at(-1)?.id ?? "—"}）`, original)}
${summaryRow(`難しい問い（${HARDER_FROM}〜）`, harder)}
${summaryRow("**全体**", results)}

「—」は対象の問いが無いもの。「検索」は、プロンプトに入れた条と、事実の根拠として引用名を渡した条を数える。「回答：語句」は語句の機械的な一致で、言い換えは × になる。「AI 採点」は模範解答と比べた AI の判定で、言い換えに強いが、AI の誤りもありうる（理由を目で見る）。

## 落ちた問い

${
  failures.length === 0
    ? "なし"
    : failures
        .map((r) => {
          const missingSources = r.sources.filter(
            (s) =>
              !r.retrieved.some((c) => c.id === s) &&
              !r.facts.some((f) => f.sources.includes(s)),
          );
          return [
            `### ${r.id}（${r.category}）${r.question}`,
            "",
            missingSources.length > 0
              ? `- 検索で取れなかった根拠：${missingSources.join("、")}`
              : null,
            `- 取り出した条：${r.retrieved.map((c) => `${c.id}（${c.similarity ?? c.via}）`).join("、")}`,
            r.facts.length > 0 ? `- 事実：${r.facts.length} 行` : null,
            r.missingPhrases && r.missingPhrases.length > 0
              ? `- 回答に無い語句：${r.missingPhrases.join("、")}`
              : null,
            r.escalated === false ? "- 担当の案内が無い" : null,
            r.judge !== null && r.judge.verdict !== "correct"
              ? `- AI 採点：${VERDICT_LABELS[r.judge.verdict]}（${r.judge.reason}）`
              : null,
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
  `${JSON.stringify({ label: args.label, date, model: retrievalOnly ? null : modelId, judgeModel: judgeEnabled ? judgeModelId : null, retriever, k: count, results }, null, 2)}\n`,
);
writeFileSync(join(outDir, `${name}.md`), markdown);
console.log(`\n${markdown.split("## 落ちた問い")[0]}`);
console.log(`結果：eval/results/${name}.md`);
if (args.langfuse) {
  console.log(
    `Langfuse：${langfuseRunUrl ?? `データセット ${LANGFUSE_DATASET_NAME} の実行 ${name}`}`,
  );
}
