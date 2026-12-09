import * as Sentry from "@sentry/nextjs";
import { getSharedSentryOptions } from "@/lib/sentry/options";

// ブラウザの Sentry（ADR-0010）。イベントは自分のサーバー（serveTunnelIntegration）経由で送る。
// リプレイは画面（質問・回答）が写るので使わない
Sentry.init({
  ...getSharedSentryOptions(),
  tunnel: true,
});

/** 画面の移動をトレースに残す */
export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
