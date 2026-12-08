import { createSupabaseServerClient } from "@/lib/supabase";
import type { Plan } from "./constants";
import {
  getDailyQuestionLimit,
  planFromStatus,
  type QuestionUsage,
} from "./plan";

/**
 * プランと質問回数の保存先（Supabase）。サーバー専用：route.ts・Server Component・Server Action・Webhook からだけ import する。
 * テーブルの設計は docs/DATA_MODEL.md、決め方は ADR-0009。
 */

/** userId の Stripe の契約の状態（Webhook で写したもの）。契約が無ければ null */
export async function getSubscriptionStatus(
  userId: string,
): Promise<string | null> {
  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase
    .from("subscriptions")
    .select("status")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data?.status ?? null;
}

/** userId のプラン。契約が無い・有効でなければ無料プラン */
export async function getPlan(userId: string): Promise<Plan> {
  return planFromStatus(await getSubscriptionStatus(userId));
}

/** 今日（日本時間）のプランと使った回数 */
export async function getQuestionUsage(userId: string): Promise<QuestionUsage> {
  const supabase = createSupabaseServerClient();
  const [plan, { data: used, error }] = await Promise.all([
    getPlan(userId),
    supabase.rpc("get_question_usage", { p_user_id: userId }),
  ]);
  if (error) throw error;
  return { plan, used: used ?? 0, limit: getDailyQuestionLimit(plan) };
}

export type ConsumeResult = QuestionUsage & {
  /** false なら上限に達していて、回数は増えていない */
  allowed: boolean;
};

/**
 * 質問を 1 回分使う。上限に達していれば増やさずに allowed: false を返す。
 * 確認と加算は DB の関数（consume_question）で 1 つの文にまとめる（同時に送られても上限を超えない）。
 */
export async function consumeQuestion(userId: string): Promise<ConsumeResult> {
  const plan = await getPlan(userId);
  const limit = getDailyQuestionLimit(plan);
  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase.rpc("consume_question", {
    p_user_id: userId,
    p_limit: limit,
  });
  if (error) throw error;
  const row = data?.[0];
  if (!row) throw new Error("consume_question が結果を返さなかった");
  return { plan, limit, used: row.used, allowed: row.allowed };
}

/** userId の Stripe の顧客 ID。まだ作っていなければ null */
export async function getStripeCustomerId(
  userId: string,
): Promise<string | null> {
  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase
    .from("subscriptions")
    .select("stripe_customer_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data?.stripe_customer_id ?? null;
}

/**
 * userId と Stripe の顧客を結び付ける。すでに結び付いていれば、先に保存された顧客 ID を返す
 * （同時に 2 回押されても、使う顧客を 1 つにそろえる）。
 */
export async function linkStripeCustomer(
  userId: string,
  customerId: string,
): Promise<string> {
  const supabase = createSupabaseServerClient();
  const { error } = await supabase.from("subscriptions").upsert(
    // updated_at は「Stripe から契約を読んだ時刻」。まだ読んでいないので一番古い時刻にする
    // （最初の Webhook の書き込みを saveSubscriptionState の古さの確認で止めない）
    {
      user_id: userId,
      stripe_customer_id: customerId,
      updated_at: NEVER_SYNCED_AT,
    },
    { onConflict: "user_id", ignoreDuplicates: true },
  );
  if (error) throw error;
  const saved = await getStripeCustomerId(userId);
  if (!saved) throw new Error("Stripe の顧客を保存できなかった");
  return saved;
}

export type SubscriptionState = {
  stripeSubscriptionId: string | null;
  status: string | null;
  priceId: string | null;
  currentPeriodEnd: string | null;
};

/** まだ Stripe から契約を読んでいない行の updated_at */
const NEVER_SYNCED_AT = new Date(0).toISOString();

export type SaveSubscriptionResult = "saved" | "stale" | "not_linked";

/**
 * Stripe の顧客の契約の状態を書き込む（Webhook からだけ呼ぶ）。listedAt は Stripe から契約を読み始めた時刻。
 * - すでにそれより後に読んだ状態が書かれていれば、古いので書かない（"stale"。同時に届いた Webhook の追い越し対策）
 * - 結び付いていない顧客（このアプリ以外で作られた顧客など）なら何も書かない（"not_linked"）
 */
export async function saveSubscriptionState(
  customerId: string,
  state: SubscriptionState,
  listedAt: Date,
): Promise<SaveSubscriptionResult> {
  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase
    .from("subscriptions")
    .update({
      stripe_subscription_id: state.stripeSubscriptionId,
      status: state.status,
      price_id: state.priceId,
      current_period_end: state.currentPeriodEnd,
      updated_at: listedAt.toISOString(),
    })
    .eq("stripe_customer_id", customerId)
    .lt("updated_at", listedAt.toISOString())
    .select("user_id");
  if (error) throw error;
  if (data.length > 0) return "saved";
  return (await isLinkedCustomer(customerId)) ? "stale" : "not_linked";
}

async function isLinkedCustomer(customerId: string): Promise<boolean> {
  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase
    .from("subscriptions")
    .select("user_id")
    .eq("stripe_customer_id", customerId)
    .maybeSingle();
  if (error) throw error;
  return data !== null;
}
