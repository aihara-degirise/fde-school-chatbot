"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { LOGIN_PATH } from "@/features/auth/constants";
import { getCurrentUser } from "@/features/auth/session";
import { getStripe, StripeNotConfiguredError } from "@/lib/stripe";
import {
  getPlan,
  getStripeCustomerId,
  linkStripeCustomer,
} from "./billing-store";
import { PLAN_PATH, type PlanErrorCode } from "./constants";

const logError = (error: unknown) => {
  console.error("[billing]", error);
};

/** Server Action の Origin（Next.js が Host と一致するか確かめている）。Stripe から戻る先に使う */
async function getOrigin(): Promise<string> {
  const origin = (await headers()).get("origin");
  if (!origin) throw new Error("Origin ヘッダーが無い");
  return origin;
}

const planUrl = (origin: string, query = "") =>
  new URL(`${PLAN_PATH}${query}`, origin).toString();

const toErrorCode = (error: unknown): PlanErrorCode =>
  error instanceof StripeNotConfiguredError ? "not_configured" : "failed";

/** Stripe の Customer Portal（解約・カードの変更・領収書）の URL */
async function createPortalUrl(userId: string, origin: string) {
  const customerId = await getStripeCustomerId(userId);
  if (!customerId) throw new Error("Stripe の顧客がまだ無い");
  const { stripe } = getStripe();
  const session = await stripe.billingPortal.sessions.create({
    customer: customerId,
    locale: "ja",
    return_url: planUrl(origin),
  });
  return session.url;
}

/** Stripe の Checkout（有料プランの申し込み）の URL */
async function createCheckoutUrl(
  user: { id: string; email: string },
  origin: string,
) {
  const { stripe, priceId } = getStripe();
  let customerId = await getStripeCustomerId(user.id);
  if (!customerId) {
    const customer = await stripe.customers.create(
      { email: user.email, metadata: { user_id: user.id } },
      // 二度押しで顧客が 2 つできないようにする
      { idempotencyKey: `customer-${user.id}` },
    );
    customerId = await linkStripeCustomer(user.id, customer.id);
  }

  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer: customerId,
    client_reference_id: user.id,
    line_items: [{ price: priceId, quantity: 1 }],
    locale: "ja",
    success_url: planUrl(origin, "?checkout=success"),
    cancel_url: planUrl(origin, "?checkout=canceled"),
  });
  if (!session.url) throw new Error("Checkout の URL が無い");
  return session.url;
}

/**
 * 有料プランに申し込む。Stripe の Checkout（Stripe がホストする支払いの画面）に移る。
 * カードの情報はこのアプリを通らない。プランの切り替えは Webhook で行う。
 * すでに有料プランなら、二重に契約させずに契約の管理の画面に移す。
 */
export async function startCheckout(): Promise<never> {
  // proxy.ts は Server Action を通すので、ここで必ず本人を確かめる
  const user = await getCurrentUser();
  if (!user) redirect(LOGIN_PATH);

  let url: string;
  try {
    const origin = await getOrigin();
    url =
      (await getPlan(user.id)) === "pro"
        ? await createPortalUrl(user.id, origin)
        : await createCheckoutUrl(user, origin);
  } catch (error) {
    logError(error);
    redirect(`${PLAN_PATH}?error=${toErrorCode(error)}`);
  }
  redirect(url);
}

/** 契約の管理（解約・カードの変更・領収書）。Stripe の Customer Portal に移る */
export async function openBillingPortal(): Promise<never> {
  const user = await getCurrentUser();
  if (!user) redirect(LOGIN_PATH);

  let url: string;
  try {
    url = await createPortalUrl(user.id, await getOrigin());
  } catch (error) {
    logError(error);
    redirect(`${PLAN_PATH}?error=${toErrorCode(error)}`);
  }
  redirect(url);
}
