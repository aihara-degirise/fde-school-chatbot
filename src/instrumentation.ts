import * as Sentry from "@sentry/nextjs";

/**
 * サーバー（Node・Edge）で Sentry を始める（ADR-0010）。DSN が無ければ何も送らない。
 * Node では Langfuse への AI の呼び出しの記録も始める（ADR-0016）。キーが無ければ何も送らない。
 * Sentry を先に始める（OpenTelemetry のグローバルの設定は Sentry のものを使う）
 */
export async function register() {
  // biome-ignore lint/style/noProcessEnv: Next.js が実行環境を知らせる値（設定ではない）
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./lib/sentry/server");
    const { startLangfuse } = await import("./lib/langfuse/server");
    startLangfuse();
  }
  // biome-ignore lint/style/noProcessEnv: Next.js が実行環境を知らせる値（設定ではない）
  if (process.env.NEXT_RUNTIME === "edge") {
    await import("./lib/sentry/edge");
  }
}

/** catch されずに落ちたサーバーのエラー（描画・Route Handler・Server Action・proxy）を送る */
export const onRequestError = Sentry.captureRequestError;
