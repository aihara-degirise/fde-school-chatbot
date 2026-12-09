// Stripe のテストモードに、有料プラン（月額）の Price と Customer Portal の設定を作り、
// STRIPE_PRICE_ID と STRIPE_WEBHOOK_SECRET を .env.local に書く（ADR-0009）。何度実行しても増やさない。
// 使い方: pnpm stripe:setup -- --amount 980   （--amount は Price をまだ作っていないときだけ要る。単位は円）
// Stripe CLI（stripe）を使う。.env.local の STRIPE_SECRET_KEY（sk_test_...）があればそれで、無ければ `stripe login` の認証で動く。
// 本番（live）のキーでは動かない。
import { execFile } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { getServerEnv } from "@/env";
import { STRIPE_WEBHOOK_EVENTS } from "@/features/billing/constants";
import {
  isTestModeKey,
  PRO_PRICE_LOOKUP_KEY,
  PRO_PRODUCT_NAME,
  parseAmountYen,
  setEnvValue,
} from "@/features/billing/stripe-setup";

const run = promisify(execFile);
const envPath = join(import.meta.dirname, "..", ".env.local");
const secretKey = getServerEnv().STRIPE_SECRET_KEY;

function fail(message: string): never {
  console.error(`\n✗ ${message}`);
  process.exit(1);
}

if (secretKey && !isTestModeKey(secretKey)) {
  fail(
    "STRIPE_SECRET_KEY がテストモードのキー（sk_test_...）ではありません。本番のキーでは設定を作りません。",
  );
}

// シェルに STRIPE_API_KEY があると CLI はそれを使うので、テストモードのキーでなければ渡さない
const { STRIPE_API_KEY: inheritedKey, ...baseEnv } = process.env;
const apiKey =
  secretKey ??
  (inheritedKey && isTestModeKey(inheritedKey) ? inheritedKey : undefined);

/** Stripe CLI を実行する。キーはコマンドの引数ではなく環境変数で渡す（プロセスの一覧に出さない） */
async function stripe(args: string[]): Promise<string> {
  try {
    const { stdout } = await run("stripe", args, {
      env: apiKey ? { ...baseEnv, STRIPE_API_KEY: apiKey } : baseEnv,
    });
    return stdout.trim();
  } catch (error) {
    const err = error as NodeJS.ErrnoException & { stderr?: string };
    if (err.code === "ENOENT") {
      fail("Stripe CLI（stripe）が見つかりません。インストールしてください。");
    }
    // 中身にキーが含まれることがあるので、そのままは出さない
    if (/api key|not configured|login/i.test(err.stderr ?? "")) {
      fail(
        "Stripe に接続できません。`stripe login` を実行するか、.env.local に STRIPE_SECRET_KEY（sk_test_...）を入れてください。",
      );
    }
    fail(`Stripe CLI が失敗しました（stripe ${args.slice(0, 2).join(" ")}）`);
  }
}

type StripeList<T> = { data: T[] };
type Price = { id: string; livemode: boolean; unit_amount: number | null };
type PortalConfiguration = { id: string; livemode: boolean };

const assertTestMode = (object: { livemode: boolean }) => {
  if (object.livemode)
    fail("本番（live）のアカウントにつながっています。中止しました。");
};

// 1. 有料プランの Price（lookup key で探し、無ければ作る）
const prices = JSON.parse(
  await stripe(["prices", "list", "--lookup-keys", PRO_PRICE_LOOKUP_KEY]),
) as StripeList<Price>;
let price = prices.data[0];
if (price) {
  assertTestMode(price);
  console.log(
    `✓ 有料プランの Price はもうあります（${price.unit_amount} 円/月）`,
  );
} else {
  const amountArg = process.argv[process.argv.indexOf("--amount") + 1];
  const amount = process.argv.includes("--amount")
    ? parseAmountYen(amountArg)
    : null;
  if (amount === null) {
    fail(
      "有料プランの金額を指定してください（例：pnpm stripe:setup -- --amount 980）。単位は円です。",
    );
  }
  price = JSON.parse(
    await stripe([
      "prices",
      "create",
      "-d",
      "currency=jpy",
      "-d",
      `unit_amount=${amount}`,
      "-d",
      "recurring[interval]=month",
      "-d",
      `lookup_key=${PRO_PRICE_LOOKUP_KEY}`,
      "-d",
      `product_data[name]=${PRO_PRODUCT_NAME}`,
    ]),
  ) as Price;
  assertTestMode(price);
  console.log(`✓ 有料プランの Price を作りました（${amount} 円/月）`);
}

// 2. Customer Portal（既定の設定が無ければ、解約・お支払い方法・請求の履歴を使えるようにして作る）
const portals = JSON.parse(
  await stripe([
    "billing_portal",
    "configurations",
    "list",
    "-d",
    "is_default=true",
    "-d",
    "active=true",
  ]),
) as StripeList<PortalConfiguration>;
if (portals.data[0]) {
  assertTestMode(portals.data[0]);
  console.log("✓ Customer Portal の設定はもうあります");
} else {
  const portal = JSON.parse(
    await stripe([
      "billing_portal",
      "configurations",
      "create",
      "-d",
      "features[subscription_cancel][enabled]=true",
      "-d",
      "features[subscription_cancel][mode]=at_period_end",
      "-d",
      "features[payment_method_update][enabled]=true",
      "-d",
      "features[invoice_history][enabled]=true",
    ]),
  ) as PortalConfiguration;
  assertTestMode(portal);
  console.log("✓ Customer Portal の設定を作りました");
}

// 3. ローカルの Webhook の署名の秘密（`stripe listen` が使うものと同じ）
// 新しい Stripe CLI は listen にイベントの指定を求めるので、pnpm stripe:listen と同じものを渡す
const webhookSecret = await stripe([
  "listen",
  "--events",
  STRIPE_WEBHOOK_EVENTS.join(","),
  "--print-secret",
]);
if (!webhookSecret.startsWith("whsec_")) {
  fail("Webhook の署名の秘密を取得できませんでした");
}

// 4. .env.local に書く（値は画面に出さない）
let env = existsSync(envPath) ? readFileSync(envPath, "utf8") : "";
env = setEnvValue(env, "STRIPE_PRICE_ID", price.id);
env = setEnvValue(env, "STRIPE_WEBHOOK_SECRET", webhookSecret);
writeFileSync(envPath, env);
console.log(
  "✓ .env.local に STRIPE_PRICE_ID と STRIPE_WEBHOOK_SECRET を書きました",
);

console.log("\n次にやること：");
if (!secretKey) {
  console.log(
    "- .env.local の STRIPE_SECRET_KEY に、ダッシュボード（テストモード）の Developers → API keys の Secret key（sk_test_...）を入れる",
  );
}
console.log(
  "- pnpm dev と別のターミナルで pnpm stripe:listen を実行する（Webhook をローカルに転送する）",
);
console.log("- /plan から申し込み、テストカード 4242 4242 4242 4242 で支払う");
