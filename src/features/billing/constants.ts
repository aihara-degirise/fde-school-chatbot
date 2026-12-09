/**
 * プランと 1 日の質問回数（ADR-0009）。画面（Client）からも読むので、サーバー専用のものを import しない。
 * 回数の区切りは日本時間の 0 時（DB の usage_today()）。
 */

export const PLANS = ["free", "pro"] as const;

export type Plan = (typeof PLANS)[number];

/** 1 日（日本時間）に質問できる回数 */
export const DAILY_QUESTION_LIMITS: Record<Plan, number> = {
  free: 10,
  pro: 200,
};

export const PLAN_LABELS: Record<Plan, string> = {
  free: "無料プラン",
  pro: "有料プラン",
};

/** プランの画面 */
export const PLAN_PATH = "/plan";

/** Stripe の Webhook を受ける URL（ログインしていない Stripe から呼ばれるので proxy.ts で通す） */
export const STRIPE_WEBHOOK_PATH = "/api/stripe/webhook";

/**
 * Webhook で受け取る Stripe のイベント（契約の状態が変わりうるもの）。
 * package.json の `stripe:listen` の --events と同じにする（stripe-setup.test.ts が確かめる）
 */
export const STRIPE_WEBHOOK_EVENTS = [
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
] as const;

/**
 * プランの画面の `?checkout=` と `?error=` に付けるコード。中身（Stripe の応答）は画面に出さない。
 */
export const PLAN_NOTICE_CODES = ["success", "canceled"] as const;
export type PlanNoticeCode = (typeof PLAN_NOTICE_CODES)[number];

export const PLAN_ERROR_CODES = ["failed", "not_configured"] as const;
export type PlanErrorCode = (typeof PLAN_ERROR_CODES)[number];

export function isPlanNoticeCode(value: unknown): value is PlanNoticeCode {
  return PLAN_NOTICE_CODES.some((code) => code === value);
}

export function isPlanErrorCode(value: unknown): value is PlanErrorCode {
  return PLAN_ERROR_CODES.some((code) => code === value);
}

export const PLAN_NOTICE_MESSAGES: Record<PlanNoticeCode, string> = {
  success:
    "お支払いを受け付けました。プランの切り替えまで少し時間がかかることがあります。表示が変わらないときは、ページを読み込み直してください。",
  canceled: "お支払いを取り消しました。プランは変わっていません。",
};

export const PLAN_ERROR_MESSAGES: Record<PlanErrorCode, string> = {
  failed:
    "決済の画面を開けませんでした。少し時間をおいてから、もう一度お試しください。",
  not_configured:
    "いまは有料プランに申し込めません（決済の設定がされていません）。管理者に確認してください。",
};
