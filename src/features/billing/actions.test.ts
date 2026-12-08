// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getCurrentUser } from "@/features/auth/session";
import { getStripe, StripeNotConfiguredError } from "@/lib/stripe";
import { openBillingPortal, startCheckout } from "./actions";
import {
  getStripeCustomerId,
  getSubscriptionStatus,
  linkStripeCustomer,
} from "./billing-store";

// redirect は例外で止めるので、行き先を持った例外にして確かめる
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new RedirectTo(url);
  },
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ origin: "http://localhost:3000" }),
}));
vi.mock("@/features/auth/session", () => ({ getCurrentUser: vi.fn() }));
vi.mock("./billing-store", () => ({
  getStripeCustomerId: vi.fn(),
  getSubscriptionStatus: vi.fn(),
  linkStripeCustomer: vi.fn(),
}));

// Stripe の API は呼ばない
const stripe = vi.hoisted(() => ({
  customers: { create: vi.fn() },
  checkout: { sessions: { create: vi.fn() } },
  billingPortal: { sessions: { create: vi.fn() } },
}));
vi.mock("@/lib/stripe", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/stripe")>()),
  getStripe: vi.fn(() => stripe),
  getStripePriceId: () => "price_pro",
}));

class RedirectTo extends Error {
  constructor(readonly url: string) {
    super(url);
  }
}

const USER = { id: "user-1", email: "a@example.co.jp" };

const redirectedTo = async (action: () => Promise<unknown>) => {
  try {
    await action();
  } catch (error) {
    if (error instanceof RedirectTo) return error.url;
    throw error;
  }
  throw new Error("redirect しなかった");
};

describe("billing actions", () => {
  beforeEach(() => {
    vi.mocked(getCurrentUser).mockResolvedValue(USER);
    vi.mocked(getSubscriptionStatus).mockResolvedValue(null);
    vi.mocked(getStripeCustomerId).mockResolvedValue("cus_1");
    stripe.checkout.sessions.create.mockResolvedValue({
      url: "https://checkout.stripe.test/s",
    });
    stripe.billingPortal.sessions.create.mockResolvedValue({
      url: "https://billing.stripe.test/p",
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  describe("startCheckout", () => {
    it("ログインしていなければ、Stripe を呼ばずにログイン画面へ", async () => {
      vi.mocked(getCurrentUser).mockResolvedValue(null);
      expect(await redirectedTo(startCheckout)).toBe("/login");
      expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
    });

    it("契約が無ければ、月額の Checkout に移る（戻り先は /plan）", async () => {
      expect(await redirectedTo(startCheckout)).toBe(
        "https://checkout.stripe.test/s",
      );
      expect(stripe.checkout.sessions.create).toHaveBeenCalledWith(
        expect.objectContaining({
          mode: "subscription",
          customer: "cus_1",
          client_reference_id: USER.id,
          line_items: [{ price: "price_pro", quantity: 1 }],
          success_url: "http://localhost:3000/plan?checkout=success",
          cancel_url: "http://localhost:3000/plan?checkout=canceled",
        }),
      );
    });

    it("顧客がまだ無ければ作って結び付け、保存された顧客で Checkout を作る", async () => {
      vi.mocked(getStripeCustomerId).mockResolvedValue(null);
      stripe.customers.create.mockResolvedValue({ id: "cus_new" });
      vi.mocked(linkStripeCustomer).mockResolvedValue("cus_saved_first");

      await redirectedTo(startCheckout);

      expect(stripe.customers.create).toHaveBeenCalledWith(
        { email: USER.email, metadata: { user_id: USER.id } },
        { idempotencyKey: `customer-${USER.id}-${USER.email}` },
      );
      expect(linkStripeCustomer).toHaveBeenCalledWith(USER.id, "cus_new");
      expect(stripe.checkout.sessions.create).toHaveBeenCalledWith(
        expect.objectContaining({ customer: "cus_saved_first" }),
      );
    });

    it.each(["active", "past_due"])(
      "契約が続いている（%s）なら、二重に契約させずに契約の管理へ",
      async (status) => {
        vi.mocked(getSubscriptionStatus).mockResolvedValue(status);
        expect(await redirectedTo(startCheckout)).toBe(
          "https://billing.stripe.test/p",
        );
        expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
      },
    );

    it("決済の設定が無ければ not_configured の案内へ", async () => {
      vi.mocked(getStripe).mockImplementationOnce(() => {
        throw new StripeNotConfiguredError();
      });
      expect(await redirectedTo(startCheckout)).toBe(
        "/plan?error=not_configured",
      );
    });

    it("Stripe のエラーは中身を出さずに failed の案内へ", async () => {
      stripe.checkout.sessions.create.mockRejectedValue(
        new Error("sk_test_secret in message"),
      );
      expect(await redirectedTo(startCheckout)).toBe("/plan?error=failed");
    });
  });

  describe("openBillingPortal", () => {
    it("ログインしていなければログイン画面へ", async () => {
      vi.mocked(getCurrentUser).mockResolvedValue(null);
      expect(await redirectedTo(openBillingPortal)).toBe("/login");
    });

    it("本人の顧客で Customer Portal に移る", async () => {
      expect(await redirectedTo(openBillingPortal)).toBe(
        "https://billing.stripe.test/p",
      );
      expect(stripe.billingPortal.sessions.create).toHaveBeenCalledWith(
        expect.objectContaining({
          customer: "cus_1",
          return_url: "http://localhost:3000/plan",
        }),
      );
    });

    it("顧客がまだ無ければ failed の案内へ", async () => {
      vi.mocked(getStripeCustomerId).mockResolvedValue(null);
      expect(await redirectedTo(openBillingPortal)).toBe("/plan?error=failed");
    });
  });
});
