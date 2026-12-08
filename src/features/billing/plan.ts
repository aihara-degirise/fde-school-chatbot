import { DAILY_QUESTION_LIMITS, type Plan } from "./constants";

/** 有料プランとして扱う Stripe の契約の状態。支払いの遅れ（past_due など）は無料プランに戻す */
const PAID_STATUSES: readonly string[] = ["active", "trialing"];

/** Stripe の契約の状態からプランを決める。契約が無ければ無料プラン */
export function planFromStatus(status: string | null | undefined): Plan {
  return status && PAID_STATUSES.includes(status) ? "pro" : "free";
}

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
