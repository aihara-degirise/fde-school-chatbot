import { LangfuseClient } from "@langfuse/client";
import { getServerEnv } from "@/env";
import { reportError } from "@/lib/report-error";
import { maskEmails } from "./mask";
import { flushLangfuse, isLangfuseEnabled, startLangfuse } from "./server";

/** データセットの 1 件（評価用の問い） */
export type ExperimentItem = {
  /** データセットの中で変わらない id（付け直さない） */
  id: string;
  input: unknown;
  expectedOutput: unknown;
  metadata: Record<string, unknown>;
};

/** 1 件に付けるスコア。value は 0〜1 の数、または真偽（1 / 0） */
export type ExperimentScore = {
  name: string;
  value: number;
  dataType: "NUMERIC" | "BOOLEAN";
  comment?: string;
};

type RunExperimentParams = {
  /** Langfuse のデータセットの名前 */
  datasetName: string;
  datasetDescription: string;
  /** データセットの中身（正）。Langfuse の側をこれにそろえてから実行する */
  items: ExperimentItem[];
  /** 実行する件の id（一部だけ試すとき）。省くと items のすべて。データセットには items のすべてを置く */
  onlyIds?: string[];
  /** 実験の名前（同じ条件の実行をまとめる。例：ontology） */
  name: string;
  /** この実行の名前（実行ごとに変える。例：2026-12-11-ontology） */
  runName: string;
  description: string;
  metadata: Record<string, unknown>;
  /** 1 件を実行して出力を返す。この中の ai-sdk の呼び出しが、その件のトレースに入る */
  task: (item: ExperimentItem) => Promise<unknown>;
  /** 実行した 1 件のスコア（task の後に呼ばれる） */
  scores: (item: ExperimentItem) => ExperimentScore[];
};

/** Langfuse の中での項目の id（プロジェクトの中で重ならないよう、データセットの名前を付ける） */
const itemKey = (datasetName: string, id: string) => `${datasetName}-${id}`;

/** 文字列の中のメールアドレスを消す（データセットは API で直接送るので、トレースのマスクを通らない） */
const masked = (value: unknown): unknown => {
  if (typeof value === "string") return maskEmails(value);
  if (Array.isArray(value)) return value.map(masked);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [key, masked(inner)]),
    );
  }
  return value;
};

/** Langfuse に置くメタデータ。採点のときにどの件かを引けるよう、id を必ず入れる */
const storedMetadata = (item: ExperimentItem) => ({
  ...(masked(item.metadata) as Record<string, unknown>),
  id: item.id,
});

/** キーの順番をそろえた JSON（Langfuse は、送ったときと違う順番でキーを返す） */
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, inner: unknown) =>
    inner !== null && typeof inner === "object" && !Array.isArray(inner)
      ? Object.fromEntries(
          Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : inner,
  );

const sameContent = (a: unknown, b: unknown) => canonical(a) === canonical(b);

/** Langfuse の API が「無い」（404）と答えたエラーか */
const isNotFound = (error: unknown) =>
  typeof error === "object" &&
  error !== null &&
  "statusCode" in error &&
  error.statusCode === 404;

/**
 * Langfuse のデータセットを items にそろえる：無ければ作り、中身が違う件だけ書き、items に無い件はしまう（ARCHIVED）。
 * 変わっていない件は書かない（データセットの API は 1 分あたりの回数に上限がある）。
 */
async function syncDataset(
  client: LangfuseClient,
  { datasetName, datasetDescription, items }: RunExperimentParams,
) {
  const existing = await client.dataset
    .get(datasetName)
    .then((dataset) => dataset.items)
    .catch(async (error: unknown) => {
      // 無いときだけ作る。通信の失敗などを「無い」と見なすと、全件を書き直し、しまう処理も飛ぶ
      if (!isNotFound(error)) throw error;
      await client.api.datasets.create({
        name: datasetName,
        description: datasetDescription,
      });
      return [];
    });
  const existingById = new Map(existing.map((item) => [item.id, item]));

  for (const item of items) {
    const key = itemKey(datasetName, item.id);
    const current = existingById.get(key);
    existingById.delete(key);
    const isUnchanged =
      current !== undefined &&
      current.status === "ACTIVE" &&
      sameContent(current.input, masked(item.input)) &&
      sameContent(current.expectedOutput, masked(item.expectedOutput)) &&
      sameContent(current.metadata, storedMetadata(item));
    if (isUnchanged) continue;
    await client.dataset.createItem({
      datasetName,
      id: key,
      input: masked(item.input),
      expectedOutput: masked(item.expectedOutput),
      metadata: storedMetadata(item),
      status: "ACTIVE",
    });
  }
  // 質問集から消えた件は、過去の実行が見られるよう消さずにしまう
  for (const [key, stale] of existingById) {
    if (stale.status === "ARCHIVED") continue;
    await client.dataset.createItem({
      datasetName,
      id: key,
      input: stale.input,
      expectedOutput: stale.expectedOutput,
      metadata: stale.metadata,
      status: "ARCHIVED",
    });
  }
}

/**
 * 評価の 1 回を、Langfuse のデータセットの実行として記録する（ADR-0016）。
 * スクリプト（pnpm eval:rag --langfuse）から呼ぶ。items の順に 1 件ずつ実行する。
 * @returns Langfuse の画面でこの実行を開く URL（取れなければ undefined）
 */
export async function runLangfuseExperiment(
  params: RunExperimentParams,
): Promise<string | undefined> {
  const env = getServerEnv();
  startLangfuse();
  if (!isLangfuseEnabled()) {
    throw new Error(
      "Langfuse に送るには LANGFUSE_PUBLIC_KEY と LANGFUSE_SECRET_KEY が要る（.env.local）",
    );
  }
  const client = new LangfuseClient({
    publicKey: env.LANGFUSE_PUBLIC_KEY,
    secretKey: env.LANGFUSE_SECRET_KEY,
    baseUrl: env.LANGFUSE_BASE_URL,
  });

  await syncDataset(client, params);
  const { datasetName, items } = params;
  const itemsByKey = new Map(
    items.map((item) => [itemKey(datasetName, item.id), item]),
  );
  // Langfuse の項目（実行と結び付けるのに要る）を、items の順に並べる
  const dataset = await client.dataset.get(datasetName);
  const order = (params.onlyIds ?? items.map((item) => item.id)).map((id) =>
    itemKey(datasetName, id),
  );
  const data = dataset.items
    .filter((item) => item.status === "ACTIVE" && order.includes(item.id))
    .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  if (data.length !== order.length) {
    throw new Error(
      `Langfuse のデータセットの件数が合わない（${data.length} / ${order.length}）`,
    );
  }
  const itemOf = (key: unknown) => {
    const item = typeof key === "string" ? itemsByKey.get(key) : undefined;
    if (!item) throw new Error("データセットに無い項目が渡された");
    return item;
  };

  try {
    // SDK は「OpenTelemetry が設定されていない」と警告し、URL も返さない（グローバルの登録だけを見るため）。
    // このプロジェクトは Sentry と分けるためにグローバルに登録していない（ADR-0016）。トレースは届く
    const result = await client.experiment.run({
      name: params.name,
      runName: params.runName,
      description: params.description,
      metadata: params.metadata,
      data,
      // 並べて実行しない（回答のモデルが混むと 429 になる。出力の順番もそろえる）
      maxConcurrency: 1,
      task: (item) => params.task(itemOf("id" in item ? item.id : undefined)),
      evaluators: [
        async ({ metadata }) =>
          params.scores(
            itemOf(itemKey(datasetName, String(metadata?.id ?? ""))),
          ),
      ],
    });
    return (
      result.datasetRunUrl ??
      (await client
        .getExperimentUrl(result.experimentId)
        .catch((error: unknown) => {
          // URL が作れなくても、送った記録は残っている
          reportError("langfuse", error);
          return undefined;
        }))
    );
  } finally {
    await client.flush();
    await flushLangfuse();
  }
}
