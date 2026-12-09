import * as Sentry from "@sentry/nextjs";

/** サーバー（Node・Edge）で Sentry を始める（ADR-0010）。DSN が無ければ何も送らない */
export async function register() {
  // biome-ignore lint/style/noProcessEnv: Next.js が実行環境を知らせる値（設定ではない）
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./lib/sentry/server");
  }
  // biome-ignore lint/style/noProcessEnv: Next.js が実行環境を知らせる値（設定ではない）
  if (process.env.NEXT_RUNTIME === "edge") {
    await import("./lib/sentry/edge");
  }
}

/** catch されずに落ちたサーバーのエラー（描画・Route Handler・Server Action・proxy）を送る */
export const onRequestError = Sentry.captureRequestError;
