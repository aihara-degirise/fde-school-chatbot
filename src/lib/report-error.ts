import * as Sentry from "@sentry/nextjs";

/** ユーザーが止めた・接続が切れただけのもの。エラーとして送らない */
function isAbortError(error: unknown): boolean {
  // DOMException は実行環境によって Error を継承しないので、name で見る
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    error.name === "AbortError"
  );
}

/**
 * catch したエラーをサーバーのログに残し、Sentry にも送る（ADR-0010）。
 * 画面・レスポンスには出さない（呼び出し側で日本語の案内・エラーコードに置き換える）。
 * @param area どこで起きたか（ログの接頭辞と Sentry のタグ。例："api/chat"）
 */
export function reportError(area: string, error: unknown): void {
  console.error(`[${area}]`, error);
  if (isAbortError(error)) return;
  Sentry.captureException(error, { tags: { area } });
}
