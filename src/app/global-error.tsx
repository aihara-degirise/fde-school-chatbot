"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";
import "./globals.css";

/** サーバーで起きたエラーは digest が付き、onRequestError ですでに送っている */
function isServerError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "digest" in error;
}

/**
 * どの画面でも拾えなかったエラーの画面（ルートのレイアウトの代わりに出る）。
 * ブラウザで起きたエラーを Sentry に送り（ADR-0010）、エラーの中身は出さない。
 */
export default function GlobalError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    if (!isServerError(error)) Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="ja" className="h-full antialiased">
      <body className="h-full font-sans">
        <title>エラー | 社内ヘルプチャット</title>
        <main className="mx-auto flex h-dvh w-full max-w-3xl flex-col items-center justify-center gap-4 px-4 text-center">
          <h1 className="text-lg font-semibold text-foreground">
            問題が起きたため、画面を表示できませんでした
          </h1>
          <p className="text-sm text-muted">
            時間をおいて、もう一度お試しください。
          </p>
          <button
            type="button"
            onClick={() => retry()}
            className="flex min-h-11 items-center rounded-xl border border-line bg-surface px-4 text-sm font-medium text-foreground hover:border-brand hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            もう一度読み込む
          </button>
        </main>
      </body>
    </html>
  );
}
