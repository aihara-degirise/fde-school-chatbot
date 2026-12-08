import Stripe from "stripe";
import { getServerEnv } from "@/env";

export class StripeNotConfiguredError extends Error {
  constructor() {
    super("STRIPE_SECRET_KEY・STRIPE_PRICE_ID のどれかが設定されていない");
    this.name = "StripeNotConfiguredError";
  }
}

/** 決済の設定（キーと有料プランの Price ID）があるか。無ければプランの画面で決済のボタンを出さない */
export function isStripeConfigured(): boolean {
  const env = getServerEnv();
  return Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_PRICE_ID);
}

/**
 * サーバー専用の Stripe クライアント（ADR-0009）。Server Action と Webhook の Route Handler からだけ呼ぶ。
 * キーはブラウザに渡さない（支払いの画面は Stripe がホストする Checkout を使う）。
 */
export function getStripe(): { stripe: Stripe; priceId: string } {
  const env = getServerEnv();
  if (!env.STRIPE_SECRET_KEY || !env.STRIPE_PRICE_ID) {
    throw new StripeNotConfiguredError();
  }
  return {
    stripe: new Stripe(env.STRIPE_SECRET_KEY),
    priceId: env.STRIPE_PRICE_ID,
  };
}
