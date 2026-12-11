// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type ExperimentItem, runLangfuseExperiment } from "./experiment";
import { flushLangfuse, isLangfuseEnabled } from "./server";

// Langfuse には接続しない。データセットの中身をメモリに持つ偽のクライアントに差し替える
const fake = vi.hoisted(() => ({
  exists: false,
  items: [] as {
    id: string;
    status: string;
    input: unknown;
    expectedOutput: unknown;
    metadata: unknown;
  }[],
  created: [] as string[],
  writes: [] as { id: string; status: string }[],
  run: undefined as
    | undefined
    | {
        name: string;
        runName: string;
        maxConcurrency: number;
        ids: string[];
        outputs: unknown[];
        scores: unknown[];
      },
  flushed: 0,
  getError: undefined as Error | undefined,
}));

vi.mock("@langfuse/client", () => ({
  LangfuseClient: class {
    api = {
      datasets: {
        create: async ({ name }: { name: string }) => {
          fake.exists = true;
          fake.created.push(name);
        },
      },
    };
    dataset = {
      get: async () => {
        if (fake.getError) throw fake.getError;
        if (!fake.exists) {
          throw Object.assign(new Error("Not found"), { statusCode: 404 });
        }
        // 実際の Langfuse と同じく、メタデータのキーを送ったときと違う順番で返す
        return {
          items: fake.items.map((item) => ({
            ...item,
            metadata: Object.fromEntries(
              Object.entries(item.metadata as object).reverse(),
            ),
          })),
        };
      },
      createItem: async (item: (typeof fake.items)[number]) => {
        fake.writes.push({ id: item.id, status: item.status });
        fake.items = [
          ...fake.items.filter((current) => current.id !== item.id),
          {
            id: item.id,
            status: item.status,
            input: item.input,
            expectedOutput: item.expectedOutput,
            metadata: item.metadata,
          },
        ];
      },
    };
    experiment = {
      run: async (params: {
        name: string;
        runName: string;
        maxConcurrency: number;
        data: (typeof fake.items)[number][];
        task: (item: unknown) => Promise<unknown>;
        evaluators: ((p: { metadata: unknown }) => Promise<unknown>)[];
      }) => {
        const outputs: unknown[] = [];
        const scores: unknown[] = [];
        for (const item of params.data) {
          outputs.push(await params.task(item));
          scores.push(await params.evaluators[0]({ metadata: item.metadata }));
        }
        fake.run = {
          name: params.name,
          runName: params.runName,
          maxConcurrency: params.maxConcurrency,
          ids: params.data.map((item) => item.id),
          outputs,
          scores,
        };
        // グローバルに OpenTelemetry を登録していないと、SDK は URL を返さない
        return { experimentId: "exp-1", datasetRunUrl: undefined };
      },
    };
    getExperimentUrl = async (id: string) =>
      `https://langfuse.example/experiments/${id}`;
    flush = async () => {
      fake.flushed += 1;
    };
  },
}));

vi.mock("./server", () => ({
  startLangfuse: vi.fn(),
  isLangfuseEnabled: vi.fn(),
  flushLangfuse: vi.fn(),
}));

const items: ExperimentItem[] = [
  { id: "Q001", input: "質問1", expectedOutput: "答え1", metadata: { c: "a" } },
  { id: "Q002", input: "質問2", expectedOutput: "答え2", metadata: { c: "b" } },
];

const run = (
  overrides: { items?: ExperimentItem[]; onlyIds?: string[] } = {},
) =>
  runLangfuseExperiment({
    datasetName: "rag-questions",
    datasetDescription: "説明",
    items,
    name: "ontology",
    runName: "2026-12-11-ontology",
    description: "説明",
    metadata: {},
    task: async (item) => `出力:${item.id}`,
    scores: (item) => [
      { name: "judge", value: 1, dataType: "NUMERIC", comment: item.id },
    ],
    ...overrides,
  });

describe("runLangfuseExperiment", () => {
  beforeEach(() => {
    vi.mocked(isLangfuseEnabled).mockReturnValue(true);
  });
  afterEach(() => {
    fake.exists = false;
    fake.items = [];
    fake.created = [];
    fake.writes = [];
    fake.run = undefined;
    fake.flushed = 0;
    fake.getError = undefined;
    vi.mocked(flushLangfuse).mockClear();
  });

  it("キーが無ければ、何も送らずにエラーで知らせる", async () => {
    vi.mocked(isLangfuseEnabled).mockReturnValue(false);
    await expect(run()).rejects.toThrow("LANGFUSE_PUBLIC_KEY");
    expect(fake.created).toEqual([]);
  });

  it("データセットが無ければ作り、すべての件を入れてから、順に 1 件ずつ実行する", async () => {
    const url = await run();

    expect(fake.created).toEqual(["rag-questions"]);
    expect(fake.writes).toEqual([
      { id: "rag-questions-Q001", status: "ACTIVE" },
      { id: "rag-questions-Q002", status: "ACTIVE" },
    ]);
    expect(fake.run).toMatchObject({
      name: "ontology",
      runName: "2026-12-11-ontology",
      maxConcurrency: 1,
      ids: ["rag-questions-Q001", "rag-questions-Q002"],
      outputs: ["出力:Q001", "出力:Q002"],
    });
    // スコアは、その件の結果から作る
    expect(fake.run?.scores).toEqual([
      [{ name: "judge", value: 1, dataType: "NUMERIC", comment: "Q001" }],
      [{ name: "judge", value: 1, dataType: "NUMERIC", comment: "Q002" }],
    ]);
    expect(url).toBe("https://langfuse.example/experiments/exp-1");
    expect(fake.flushed).toBe(1);
    expect(flushLangfuse).toHaveBeenCalled();
  });

  it("データセットに置く中身からメールアドレスを消す", async () => {
    await run({
      items: [
        {
          id: "Q001",
          input: "taro@example.com に聞けばよいですか",
          expectedOutput: "総務（soumu@example.com）に聞く",
          metadata: { must_include: ["soumu@example.com"] },
        },
      ],
    });

    expect(JSON.stringify(fake.items)).not.toContain("@example.com");
    expect(fake.items[0].input).toBe("[email] に聞けばよいですか");
  });

  it("2 回目は、中身が変わった件だけを書く", async () => {
    await run();
    fake.writes = [];

    await run({
      items: [items[0], { ...items[1], expectedOutput: "答え2（改定）" }],
    });

    expect(fake.writes).toEqual([
      { id: "rag-questions-Q002", status: "ACTIVE" },
    ]);
  });

  it("2 回目に何も変わっていなければ、1 件も書かない（キーの順番が違って返っても）", async () => {
    await run();
    fake.writes = [];

    await run();

    expect(fake.writes).toEqual([]);
  });

  it("データセットの取得が「無い」以外で失敗したら、作り直さずにエラーにする", async () => {
    await run();
    fake.created = [];
    fake.writes = [];
    fake.getError = Object.assign(new Error("Too many requests"), {
      statusCode: 429,
    });

    await expect(run()).rejects.toThrow("Too many requests");
    expect(fake.created).toEqual([]);
    expect(fake.writes).toEqual([]);
  });

  it("質問集から消えた件は消さずにしまい、実行しない", async () => {
    await run();
    fake.writes = [];

    await run({ items: [items[0]] });

    expect(fake.writes).toEqual([
      { id: "rag-questions-Q002", status: "ARCHIVED" },
    ]);
    expect(fake.run?.ids).toEqual(["rag-questions-Q001"]);
  });

  it("一部だけ試すときも、データセットにはすべてを置き、選んだ件だけを実行する", async () => {
    await run({ onlyIds: ["Q002"] });

    expect(fake.writes).toHaveLength(2);
    expect(fake.run?.ids).toEqual(["rag-questions-Q002"]);
  });
});
