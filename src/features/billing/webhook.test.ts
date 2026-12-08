import type Stripe from "stripe";
import { afterEach, describe, expect, it, vi } from "vitest";
import { saveSubscriptionState } from "./billing-store";
import {
  getEventCustomerId,
  pickSubscription,
  syncCustomerSubscription,
  toSubscriptionState,
} from "./webhook";

// DB（Supabase）には書かない
vi.mock("./billing-store", () => ({
  saveSubscriptionState: vi.fn(),
}));

const subscription = (
  id: string,
  status: Stripe.Subscription.Status,
  created: number,
) =>
  ({
    id,
    status,
    created,
    items: {
      data: [{ price: { id: "price_pro" }, current_period_end: 1_800_000_000 }],
    },
  }) as unknown as Stripe.Subscription;

const event = (type: string, object: Record<string, unknown>) =>
  ({ type, data: { object } }) as unknown as Stripe.Event;

describe("getEventCustomerId", () => {
  it("契約のイベントから顧客 ID を取り出す", () => {
    expect(
      getEventCustomerId(
        event("customer.subscription.updated", { customer: "cus_1" }),
      ),
    ).toBe("cus_1");
  });

  it("顧客がオブジェクトで届いても ID を取り出す", () => {
    expect(
      getEventCustomerId(
        event("checkout.session.completed", { customer: { id: "cus_2" } }),
      ),
    ).toBe("cus_2");
  });

  it("扱わないイベントは null", () => {
    expect(
      getEventCustomerId(event("invoice.paid", { customer: "cus_1" })),
    ).toBeNull();
  });
});

describe("pickSubscription", () => {
  it("有効な契約があれば、より新しい解約済みの契約よりも優先する", () => {
    const active = subscription("sub_active", "active", 100);
    const canceled = subscription("sub_canceled", "canceled", 200);
    expect(pickSubscription([canceled, active])).toBe(active);
  });

  it("有効な契約が無ければ、一番新しい契約を使う", () => {
    const older = subscription("sub_old", "canceled", 100);
    const newer = subscription("sub_new", "past_due", 200);
    expect(pickSubscription([older, newer])).toBe(newer);
  });

  it("契約が無ければ null", () => {
    expect(pickSubscription([])).toBeNull();
  });
});

describe("toSubscriptionState", () => {
  it("契約の ID・状態・Price・期間の終わりを写す", () => {
    expect(toSubscriptionState(subscription("sub_1", "active", 1))).toEqual({
      stripeSubscriptionId: "sub_1",
      status: "active",
      priceId: "price_pro",
      currentPeriodEnd: new Date(1_800_000_000 * 1000).toISOString(),
    });
  });

  it("契約が無ければすべて null（無料プランに戻る）", () => {
    expect(toSubscriptionState(null)).toEqual({
      stripeSubscriptionId: null,
      status: null,
      priceId: null,
      currentPeriodEnd: null,
    });
  });
});

describe("syncCustomerSubscription", () => {
  afterEach(() => {
    vi.mocked(saveSubscriptionState).mockReset();
    vi.restoreAllMocks();
  });

  const stripeWith = (subscriptions: Stripe.Subscription[]) => {
    const list = vi.fn().mockResolvedValue({ data: subscriptions });
    return {
      list,
      stripe: { subscriptions: { list } } as unknown as Stripe,
    };
  };

  it("Stripe から顧客の契約を読み直して DB に写す（イベントの中身は使わない）", async () => {
    vi.mocked(saveSubscriptionState).mockResolvedValue("saved");
    const { stripe, list } = stripeWith([subscription("sub_1", "active", 1)]);

    await syncCustomerSubscription(stripe, "cus_1");

    expect(list).toHaveBeenCalledWith({
      customer: "cus_1",
      status: "all",
      limit: 100,
    });
    expect(saveSubscriptionState).toHaveBeenCalledWith(
      "cus_1",
      expect.objectContaining({
        stripeSubscriptionId: "sub_1",
        status: "active",
      }),
      expect.any(Date),
    );
  });

  it("読み始めた時刻を渡す（後から読んだ状態を古い状態で上書きしないため）", async () => {
    vi.mocked(saveSubscriptionState).mockResolvedValue("stale");
    const before = Date.now();
    const { stripe } = stripeWith([]);

    await syncCustomerSubscription(stripe, "cus_1");

    const listedAt = vi.mocked(saveSubscriptionState).mock.calls[0][2];
    expect(listedAt.getTime()).toBeGreaterThanOrEqual(before);
  });

  it("結び付いていない顧客なら、警告だけ出して失敗にしない", async () => {
    vi.mocked(saveSubscriptionState).mockResolvedValue("not_linked");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { stripe } = stripeWith([]);

    await expect(
      syncCustomerSubscription(stripe, "cus_unknown"),
    ).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
  });
});
