import type Stripe from "stripe";
import { type SubscriptionState, saveSubscriptionState } from "./billing-store";
import { planFromStatus } from "./plan";

/**
 * Stripe の Webhook のイベントを受けて、契約の状態を DB に写す（ADR-0009）。サーバー専用。
 * イベントの順番は保証されないので、イベントの中身は使わず、そのたびに Stripe から顧客の契約を読み直して書く。
 */

/** 契約の状態が変わりうるイベント。これ以外は受け取っても何もしない */
const HANDLED_EVENTS: ReadonlySet<string> = new Set([
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
]);

const toId = (value: string | { id: string } | null | undefined) =>
  typeof value === "string" ? value : (value?.id ?? null);

/** イベントの対象の顧客 ID。扱わないイベントなら null */
export function getEventCustomerId(event: Stripe.Event): string | null {
  if (!HANDLED_EVENTS.has(event.type)) return null;
  const object = event.data.object as {
    customer?: string | { id: string } | null;
  };
  return toId(object.customer);
}

/**
 * 顧客の契約の中から、プランを決める 1 件を選ぶ。
 * 有効な契約があればそれを、無ければ一番新しい契約（解約済みなど）を使う。
 */
export function pickSubscription(
  subscriptions: readonly Stripe.Subscription[],
): Stripe.Subscription | null {
  const newestFirst = [...subscriptions].sort((a, b) => b.created - a.created);
  return (
    newestFirst.find(
      (subscription) => planFromStatus(subscription.status) === "pro",
    ) ??
    newestFirst[0] ??
    null
  );
}

export function toSubscriptionState(
  subscription: Stripe.Subscription | null,
): SubscriptionState {
  if (!subscription) {
    return {
      stripeSubscriptionId: null,
      status: null,
      priceId: null,
      currentPeriodEnd: null,
    };
  }
  const item = subscription.items.data[0];
  return {
    stripeSubscriptionId: subscription.id,
    status: subscription.status,
    priceId: item?.price.id ?? null,
    currentPeriodEnd: item
      ? new Date(item.current_period_end * 1000).toISOString()
      : null,
  };
}

/** Stripe から顧客の契約を読み直し、DB に写す */
export async function syncCustomerSubscription(
  stripe: Stripe,
  customerId: string,
): Promise<void> {
  // 読み始めた時刻。後から読んだ状態がすでに書かれていれば、こちらは古いので書かない
  const listedAt = new Date();
  const { data } = await stripe.subscriptions.list({
    customer: customerId,
    status: "all",
    // 1 回で読める最大の件数（解約・申し込みを繰り返した人でも有効な契約を取りこぼさない）
    limit: 100,
  });
  const result = await saveSubscriptionState(
    customerId,
    toSubscriptionState(pickSubscription(data)),
    listedAt,
  );
  if (result === "not_linked") {
    // このアプリで作っていない顧客。ほかのユーザーのプランを変えないよう、何も書かない
    console.warn("[stripe] 結び付いていない顧客のイベントを無視した");
  }
}
