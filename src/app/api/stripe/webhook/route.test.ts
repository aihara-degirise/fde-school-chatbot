// @vitest-environment node
import Stripe from "stripe";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { syncCustomerSubscription } from "@/features/billing/webhook";
import { POST } from "./route";

// 契約の読み直し（Stripe の API・Supabase）は呼ばない。イベントの振り分けは本物を使う
vi.mock("@/features/billing/webhook", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/billing/webhook")>()),
  syncCustomerSubscription: vi.fn(),
}));

const WEBHOOK_SECRET = "whsec_test_secret";

/** Stripe と同じ形の署名を付けた Webhook のリクエスト（署名の確認は本物の Stripe のライブラリで行う） */
const signedRequest = async (
  payload: Record<string, unknown>,
  secret = WEBHOOK_SECRET,
) => {
  const body = JSON.stringify(payload);
  const signature = await new Stripe(
    "sk_test_dummy",
  ).webhooks.generateTestHeaderStringAsync({
    payload: body,
    secret,
  });
  return new Request("http://localhost/api/stripe/webhook", {
    method: "POST",
    headers: { "stripe-signature": signature },
    body,
  });
};

const subscriptionEvent = (type: string) => ({
  id: "evt_1",
  object: "event",
  type,
  data: { object: { id: "sub_1", object: "subscription", customer: "cus_1" } },
});

describe("POST /api/stripe/webhook", () => {
  beforeEach(() => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_dummy");
    vi.stubEnv("STRIPE_PRICE_ID", "price_pro");
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", WEBHOOK_SECRET);
    vi.mocked(syncCustomerSubscription).mockResolvedValue();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.mocked(syncCustomerSubscription).mockReset();
  });

  it("署名が正しい契約のイベントなら、その顧客の契約を写す", async () => {
    const res = await POST(
      await signedRequest(subscriptionEvent("customer.subscription.updated")),
    );
    expect(res.status).toBe(200);
    expect(syncCustomerSubscription).toHaveBeenCalledWith(
      expect.anything(),
      "cus_1",
    );
  });

  it("署名が違えば 400 で断り、何も書かない", async () => {
    const res = await POST(
      await signedRequest(
        subscriptionEvent("customer.subscription.updated"),
        "whsec_wrong",
      ),
    );
    expect(res.status).toBe(400);
    expect(await res.text()).toBe("bad_signature");
    expect(syncCustomerSubscription).not.toHaveBeenCalled();
  });

  it("署名が無ければ 400", async () => {
    const res = await POST(
      new Request("http://localhost/api/stripe/webhook", {
        method: "POST",
        body: JSON.stringify(
          subscriptionEvent("customer.subscription.updated"),
        ),
      }),
    );
    expect(res.status).toBe(400);
    expect(syncCustomerSubscription).not.toHaveBeenCalled();
  });

  it("扱わないイベントは 200 で受け取り、何も書かない", async () => {
    const res = await POST(
      await signedRequest(subscriptionEvent("invoice.paid")),
    );
    expect(res.status).toBe(200);
    expect(syncCustomerSubscription).not.toHaveBeenCalled();
  });

  it("写すのに失敗したら 500（Stripe が送り直す）。中身は返さない", async () => {
    vi.mocked(syncCustomerSubscription).mockRejectedValue(
      new Error("secret detail"),
    );
    const res = await POST(
      await signedRequest(subscriptionEvent("customer.subscription.deleted")),
    );
    expect(res.status).toBe(500);
    expect(await res.text()).toBe("failed");
  });

  it("Webhook の秘密が設定されていなければ 500", async () => {
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "");
    const res = await POST(
      await signedRequest(subscriptionEvent("customer.subscription.updated")),
    );
    expect(res.status).toBe(500);
    expect(syncCustomerSubscription).not.toHaveBeenCalled();
  });
});
