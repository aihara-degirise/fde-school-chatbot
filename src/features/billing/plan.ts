import { DAILY_QUESTION_LIMITS, type Plan } from "./constants";

/** 有料プランとして扱う Stripe の契約の状態。支払いの遅れ（past_due など）は無料プランに戻す */
const PAID_STATUSES: readonly string[] = ["active", "trialing"];

/** Stripe の契約の状態からプランを決める。契約が無ければ無料プラン */
export function planFromStatus(status: string | null | undefined): Plan {
  return status && PAID_STATUSES.includes(status) ? "pro" : "free";
}

/**
 * Stripe にまだ続いている契約があるか（支払いの遅れ・一時停止・初回の支払い待ちも含む）。
 * あれば新しく申し込ませず、契約の管理（Customer Portal）に移す（二重に請求しないため）
 */
export function hasLiveSubscription(status: string | null | undefined) {
  return Boolean(status) && !ENDED_STATUSES.includes(status as string);
}

/** 終わった契約の状態。これ以外の状態の契約は Stripe がまだ請求しうる */
const ENDED_STATUSES: readonly string[] = ["canceled", "incomplete_expired"];

export function getDailyQuestionLimit(plan: Plan): number {
  return DAILY_QUESTION_LIMITS[plan];
}

export type QuestionUsage = {
  plan: Plan;
  /** 今日（日本時間）使った回数 */
  used: number;
  /** 今日の上限 */
  limit: number;
};

/** 今日あと何回質問できるか（使いすぎでもマイナスにしない） */
export const remainingQuestions = ({ used, limit }: QuestionUsage) =>
  Math.max(0, limit - used);
