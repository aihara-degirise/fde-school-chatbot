import type * as Sentry from "@sentry/nextjs";
import { publicEnv } from "@/env.public";
import { scrubBreadcrumb, scrubEvent, scrubSpan } from "./scrub";

/** トレースを送る割合（ADR-0010） */
export const TRACES_SAMPLE_RATE = 0.1;

/** Sentry.init が受け取る設定（サーバー・Edge・ブラウザの共通部分） */
type SentryOptions = Parameters<typeof Sentry.init>[0];

/**
 * サーバー・Edge・ブラウザで共通の Sentry の設定（ADR-0010）。
 * DSN が無ければ送らない。個人情報は集めず、送る前にも scrub で消す。リプレイは使わない。
 */
export function getSharedSentryOptions(): SentryOptions {
  const dsn = publicEnv.NEXT_PUBLIC_SENTRY_DSN;
  return {
    dsn,
    enabled: dsn !== undefined,
    tracesSampleRate: TRACES_SAMPLE_RATE,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: {
        request: { allow: ["user-agent", "content-type"] },
        response: false,
      },
      httpBodies: [],
      urlQueryParams: false,
      // AI の呼び出しの入力（質問・社内資料）と出力（回答）を送らない
      genAI: { inputs: false, outputs: false },
      databaseQueryData: false,
      stackFrameVariables: false,
    },
    beforeSend: scrubEvent,
    // トレースは span ごとに送られる（beforeSendTransaction は呼ばれない）
    beforeSendSpan: scrubSpan,
    beforeBreadcrumb: scrubBreadcrumb,
  };
}
