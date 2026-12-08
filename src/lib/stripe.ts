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
 * Price ID は申し込みのときだけ要るので、ここでは求めない（Webhook と契約の管理は Price ID が無くても動かす）。
 */
export function getStripe(): Stripe {
  const key = getServerEnv().STRIPE_SECRET_KEY;
  if (!key) throw new StripeNotConfiguredError();
  return new Stripe(key);
}

/** 有料プラン（月額）の Price ID。申し込み（Checkout）でだけ使う */
export function getStripePriceId(): string {
  const priceId = getServerEnv().STRIPE_PRICE_ID;
  if (!priceId) throw new StripeNotConfiguredError();
  return priceId;
}
