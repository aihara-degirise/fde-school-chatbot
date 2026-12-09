import type Stripe from "stripe";
import { getServerEnv } from "@/env";
import {
  getEventCustomerId,
  syncCustomerSubscription,
} from "@/features/billing/webhook";
import { reportError } from "@/lib/report-error";
import { getStripe } from "@/lib/stripe";

/** 中身はサーバーのログと Sentry にだけ残す。応答は短いコードだけにする */
const logError = (error: unknown) => {
  reportError("api/stripe/webhook", error);
};

/**
 * Stripe の Webhook（ADR-0009）。ログインしていない Stripe から呼ばれるので、proxy.ts は通す。
 * 代わりに署名（Stripe-Signature）を確かめ、確かめられないものは 400 で断る。
 * プランを切り替えるのはここだけ（決済後に戻ってくる URL では切り替えない）。
 */
export async function POST(req: Request) {
  const secret = getServerEnv().STRIPE_WEBHOOK_SECRET;
  let stripe: Stripe;
  try {
    if (!secret) throw new Error("STRIPE_WEBHOOK_SECRET が設定されていない");
    stripe = getStripe();
  } catch (error) {
    logError(error);
    return new Response("not_configured", { status: 500 });
  }

  const signature = req.headers.get("stripe-signature");
  if (!signature) return new Response("bad_signature", { status: 400 });

  let event: Stripe.Event;
  try {
    // 署名は受け取ったそのままの本文で確かめる（JSON として読み直さない）
    event = await stripe.webhooks.constructEventAsync(
      await req.text(),
      signature,
      secret,
    );
  } catch (error) {
    // 誰でも送れるので Sentry には送らない（イベントの枠を使い切られないように。ADR-0010）
    console.error("[api/stripe/webhook]", error);
    return new Response("bad_signature", { status: 400 });
  }

  const customerId = getEventCustomerId(event);
  if (!customerId) return new Response("ignored", { status: 200 });

  try {
    await syncCustomerSubscription(stripe, customerId);
  } catch (error) {
    // 500 を返すと Stripe が時間をおいて送り直す
    logError(error);
    return new Response("failed", { status: 500 });
  }
  return new Response("ok", { status: 200 });
}
