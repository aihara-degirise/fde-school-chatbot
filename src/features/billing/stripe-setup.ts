/**
 * `pnpm stripe:setup`（scripts/stripe-setup.mts）で使う純粋関数。アプリからは使わない。
 * Stripe のテストモードに有料プランの Price と Customer Portal を作り、.env.local に書く（ADR-0009）。
 */

/** 有料プラン（月額）の Price を見分ける lookup key。2 回実行しても Price を増やさない */
export const PRO_PRICE_LOOKUP_KEY = "sample_shoji_pro_monthly";

/** Stripe の商品の名前（Checkout の画面に出る） */
export const PRO_PRODUCT_NAME = "社内ヘルプチャット 有料プラン";

/** テストモードのキーか（本番のキーで商品や設定を作らない） */
export function isTestModeKey(key: string): boolean {
  return /^(sk|rk)_test_/.test(key);
}

/** 月額の金額（円）。1 以上の整数だけを受け付ける */
export function parseAmountYen(value: string | undefined): number | null {
  if (value === undefined || !/^\d+$/.test(value)) return null;
  const amount = Number(value);
  return amount >= 1 ? amount : null;
}

/**
 * .env の中身の key の行を value に置き換える。無ければ末尾に足す。
 * コメントや他の行はそのまま残す。
 */
export function setEnvValue(
  content: string,
  key: string,
  value: string,
): string {
  const line = `${key}=${value}`;
  const pattern = new RegExp(`^${key}=.*$`, "m");
  if (pattern.test(content)) return content.replace(pattern, line);
  const separator = content === "" || content.endsWith("\n") ? "" : "\n";
  return `${content}${separator}${line}\n`;
}
