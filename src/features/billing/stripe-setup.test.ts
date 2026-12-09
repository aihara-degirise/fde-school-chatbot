import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { STRIPE_WEBHOOK_EVENTS } from "./constants";
import { isTestModeKey, parseAmountYen, setEnvValue } from "./stripe-setup";

describe("isTestModeKey", () => {
  it.each(["sk_test_abc", "rk_test_abc"])("%s はテストモード", (key) => {
    expect(isTestModeKey(key)).toBe(true);
  });

  it.each(["sk_live_abc", "rk_live_abc", "pk_test_abc", ""])(
    "%s はテストモードではない",
    (key) => {
      expect(isTestModeKey(key)).toBe(false);
    },
  );
});

describe("parseAmountYen", () => {
  it("1 以上の整数を受け付ける", () => {
    expect(parseAmountYen("980")).toBe(980);
  });

  it.each([undefined, "", "0", "-1", "9.8", "abc"])(
    "%s は受け付けない",
    (value) => {
      expect(parseAmountYen(value)).toBeNull();
    },
  );
});

describe("setEnvValue", () => {
  it("空の値の行を置き換え、ほかの行とコメントは残す", () => {
    const content = "# コメント\nSTRIPE_PRICE_ID=\nOTHER=1\n";
    expect(setEnvValue(content, "STRIPE_PRICE_ID", "price_1")).toBe(
      "# コメント\nSTRIPE_PRICE_ID=price_1\nOTHER=1\n",
    );
  });

  it("すでに値があれば上書きする", () => {
    expect(
      setEnvValue(
        "STRIPE_PRICE_ID=price_old\n",
        "STRIPE_PRICE_ID",
        "price_new",
      ),
    ).toBe("STRIPE_PRICE_ID=price_new\n");
  });

  it("無ければ末尾に足す（最後に改行が無くても行を分ける）", () => {
    expect(setEnvValue("OTHER=1", "STRIPE_PRICE_ID", "price_1")).toBe(
      "OTHER=1\nSTRIPE_PRICE_ID=price_1\n",
    );
  });

  it("名前の一部が同じ別の変数は書き換えない", () => {
    expect(
      setEnvValue("MY_STRIPE_PRICE_ID=x\n", "STRIPE_PRICE_ID", "price_1"),
    ).toBe("MY_STRIPE_PRICE_ID=x\nSTRIPE_PRICE_ID=price_1\n");
  });
});

describe("pnpm stripe:listen", () => {
  it("Webhook で受け取るイベントだけを転送する（新しい Stripe CLI は --events が要る）", () => {
    const pkg = JSON.parse(
      readFileSync(join(import.meta.dirname, "../../../package.json"), "utf8"),
    ) as { scripts: Record<string, string> };
    const events = pkg.scripts["stripe:listen"].match(/--events (\S+)/)?.[1];
    expect(events?.split(",")).toEqual([...STRIPE_WEBHOOK_EVENTS]);
  });
});
