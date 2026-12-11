import { LangfuseSpanProcessor } from "@langfuse/otel";
import { setLangfuseTracerProvider } from "@langfuse/tracing";
import { LangfuseVercelAiSdkIntegration } from "@langfuse/vercel-ai-sdk";
import { context } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import {
  NodeTracerProvider,
  type ReadableSpan,
  type SpanExporter,
  type SpanProcessor,
} from "@opentelemetry/sdk-trace-node";
import { registerTelemetry } from "ai";
import { getServerEnv } from "@/env";
import { reportError } from "@/lib/report-error";
import { maskAttributes, maskEmails } from "./mask";

/** 送り切るのを待つ上限。Langfuse が遅い・止まっているときにチャットの応答を閉じるのを待たせない */
export const LANGFUSE_FLUSH_TIMEOUT_MS = 2000;

/**
 * 送り切れなかった後、待つのと知らせるのを休む時間。Langfuse が止まっている間、
 * 質問のたびに応答を閉じるのを遅らせない・同じエラーを Sentry に送り続けない
 */
export const LANGFUSE_FLUSH_PAUSE_MS = 60_000;

type LangfuseState = {
  processor: SpanProcessor;
  /** この時刻（ms）までは、送り切るのを待たない */
  flushPausedUntil: number;
};

/**
 * Langfuse に渡す前に、span からメールアドレスを消す（ADR-0016）。
 * 属性（質問・プロンプト・回答）のほか、エラーの文面が入るイベントと状態も見る。
 */
function withEmailMask(inner: SpanProcessor): SpanProcessor {
  return {
    onStart: (span, parentContext) => inner.onStart(span, parentContext),
    onEnd: (span: ReadableSpan) => {
      maskAttributes(span.attributes);
      for (const event of span.events) {
        if (event.attributes) maskAttributes(event.attributes);
      }
      if (span.status.message !== undefined) {
        span.status.message = maskEmails(span.status.message);
      }
      inner.onEnd(span);
    },
    forceFlush: () => inner.forceFlush(),
    shutdown: () => inner.shutdown(),
  };
}

// instrumentation.ts と Route Handler は別々にまとめられ、開発中は読み込み直される。
// 二重に始めないよう、モジュールの変数ではなく globalThis に持つ
const globalState = globalThis as typeof globalThis & {
  __helpchatLangfuse?: LangfuseState;
};

/** Langfuse に送る設定になっているか（キーがあって、始めてある） */
export function isLangfuseEnabled(): boolean {
  return globalState.__helpchatLangfuse !== undefined;
}

/**
 * Langfuse への記録を始める（ADR-0016）。Node.js のサーバーで 1 度だけ呼ぶ（instrumentation.ts）。
 * キーが無ければ何もしない（ローカル・テスト・CI は既定で送らない）。
 * @param options.exporter 送り先の差し替え（テスト用。渡すとキーが無くても始める）
 */
export function startLangfuse(options: { exporter?: SpanExporter } = {}): void {
  if (globalState.__helpchatLangfuse) return;
  try {
    globalState.__helpchatLangfuse = createLangfuse(options.exporter);
  } catch (error) {
    // 記録は無くても動く。設定の誤りでサーバーの起動を止めない
    reportError("langfuse", error);
  }
}

function createLangfuse(exporter?: SpanExporter): LangfuseState | undefined {
  const env = getServerEnv();
  const hasKeys =
    env.LANGFUSE_PUBLIC_KEY !== undefined &&
    env.LANGFUSE_SECRET_KEY !== undefined;
  if (!hasKeys && !exporter) return undefined;

  const processor = withEmailMask(
    new LangfuseSpanProcessor({
      publicKey: env.LANGFUSE_PUBLIC_KEY,
      secretKey: env.LANGFUSE_SECRET_KEY,
      baseUrl: env.LANGFUSE_BASE_URL,
      environment: env.NODE_ENV,
      exporter,
      // Cloud Run は応答を返し終えると CPU を止めるので、ためずにすぐ送る
      exportMode: "immediate",
    }),
  );
  // Sentry の TracerProvider（グローバル）とは分ける。グローバルに登録しないので、
  // Sentry のサンプリング（10%）と、AI の入出力を送らない設定に影響しない
  const provider = new NodeTracerProvider({ spanProcessors: [processor] });
  setLangfuseTracerProvider(provider);
  // 親子（質問 → 検索 → 回答）をつなぐのに要る。Sentry が先に用意していればそれを使う（登録は先勝ち）
  context.setGlobalContextManager(
    new AsyncLocalStorageContextManager().enable(),
  );
  // ai-sdk の呼び出し（streamText・embed）を、Langfuse 用の出口にだけ書く
  registerTelemetry(
    new LangfuseVercelAiSdkIntegration({ tracer: provider.getTracer("ai") }),
  );
  return { processor, flushPausedUntil: 0 };
}

/**
 * たまっている記録を Langfuse に送り切る。失敗・時間切れはログと Sentry に残すだけで、投げない
 * （Langfuse の不調でチャットを止めない）。失敗した後はしばらく待たずに返す（送信そのものは続く）。
 */
export async function flushLangfuse(): Promise<void> {
  const state = globalState.__helpchatLangfuse;
  if (!state || Date.now() < state.flushPausedUntil) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      state.processor.forceFlush(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Langfuse への送信が時間切れ")),
          LANGFUSE_FLUSH_TIMEOUT_MS,
        );
      }),
    ]);
  } catch (error) {
    state.flushPausedUntil = Date.now() + LANGFUSE_FLUSH_PAUSE_MS;
    reportError("langfuse", error);
  } finally {
    clearTimeout(timer);
  }
}
