import { APICallError, LoadAPIKeyError, RetryError } from "ai";

/**
 * サーバーからクライアントへ返すエラーの種類。
 * エラーの中身（キーや API の応答本文）は画面に出さず、この短いコードだけを返す。
 * unauthenticated はログインしていない（切れた）こと、unauthorized は AI のキーの誤り。
 * quota_exceeded は今日の質問回数（プランの上限）を使い切ったこと（rate_limit は AI 側の上限）。
 */
export const CHAT_ERROR_CODES = [
  "unauthenticated",
  "unauthorized",
  "rate_limit",
  "quota_exceeded",
  "network",
  "storage",
  "unknown",
] as const;

export type ChatErrorCode = (typeof CHAT_ERROR_CODES)[number];

export function isChatErrorCode(value: unknown): value is ChatErrorCode {
  return CHAT_ERROR_CODES.some((code) => code === value);
}

function getStatusCode(error: unknown): number | undefined {
  if (APICallError.isInstance(error)) return error.statusCode;
  // ストリームの途中で届くプロバイダのエラーは APICallError ではなく、code などに番号を持つ
  if (typeof error === "object" && error !== null) {
    for (const key of ["statusCode", "status", "code"] as const) {
      const value = (error as Record<string, unknown>)[key];
      if (typeof value === "number") return value;
    }
  }
  return undefined;
}

/** AI（Gemini）呼び出しのエラーを、画面に出してよい短いコードに変える */
export function toChatErrorCode(error: unknown): ChatErrorCode {
  // 再試行し尽くしたときは RetryError に包まれるので、最後のエラーで判断する
  const cause = RetryError.isInstance(error) ? error.lastError : error;

  if (LoadAPIKeyError.isInstance(cause)) return "unauthorized";

  const status = getStatusCode(cause);
  if (status === 401 || status === 403) return "unauthorized";
  if (status === 429) return "rate_limit";

  // 応答が無い（接続できない・タイムアウト）ものは通信エラー
  if (APICallError.isInstance(cause) && status === undefined) return "network";
  if (cause instanceof TypeError) return "network";

  return "unknown";
}
