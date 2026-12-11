import { z } from "zod";

/** チャットの回答に使う Gemini のモデルの既定（Vertex AI で使えるもの。ADR-0006・ADR-0013） */
export const DEFAULT_GEMINI_CHAT_MODEL = "gemini-4-hydrogen";

/** Vertex AI のロケーションの既定。gemini-4-hydrogen と gemini-embedding-2 は東京に無く global で使う（ADR-0013） */
export const DEFAULT_VERTEX_LOCATION = "global";

// 空文字は「未設定」として扱う
const optionalString = z.preprocess(
  (value) =>
    typeof value === "string" && value.trim() !== "" ? value : undefined,
  z.string().optional(),
);

/** カンマ区切りのドメイン（例：example.co.jp,example.com）。小文字にそろえ、空のものは捨てる */
const domainList = z.preprocess(
  (value) =>
    typeof value === "string"
      ? value
          .split(",")
          .map((domain) => domain.trim().toLowerCase().replace(/^@/, ""))
          .filter((domain) => domain !== "")
      : [],
  z.array(z.string()),
);

const serverEnvSchema = z.object({
  SUPABASE_URL: optionalString,
  SUPABASE_SECRET_KEY: optionalString,
  SUPABASE_PUBLISHABLE_KEY: optionalString,
  ALLOWED_EMAIL_DOMAINS: domainList,
  GOOGLE_VERTEX_PROJECT: optionalString,
  GOOGLE_VERTEX_LOCATION: optionalString.transform(
    (value) => value ?? DEFAULT_VERTEX_LOCATION,
  ),
  GEMINI_CHAT_MODEL: optionalString.transform(
    (value) => value ?? DEFAULT_GEMINI_CHAT_MODEL,
  ),
  STRIPE_SECRET_KEY: optionalString,
  STRIPE_WEBHOOK_SECRET: optionalString,
  STRIPE_PRICE_ID: optionalString,
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

/**
 * サーバー専用の環境変数。Route Handler・Server Component・proxy の中でだけ呼ぶ（クライアントから import しない）。
 * ビルド時にキーが無くても落ちないよう、モジュールの読み込み時ではなく呼び出し時に読む。
 */
export function getServerEnv(): ServerEnv {
  return serverEnvSchema.parse({
    // biome-ignore lint/style/noProcessEnv: 環境変数はこのファイルでだけ読む
    SUPABASE_URL: process.env.SUPABASE_URL,
    // biome-ignore lint/style/noProcessEnv: 環境変数はこのファイルでだけ読む
    SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
    // biome-ignore lint/style/noProcessEnv: 環境変数はこのファイルでだけ読む
    SUPABASE_PUBLISHABLE_KEY: process.env.SUPABASE_PUBLISHABLE_KEY,
    // biome-ignore lint/style/noProcessEnv: 環境変数はこのファイルでだけ読む
    ALLOWED_EMAIL_DOMAINS: process.env.ALLOWED_EMAIL_DOMAINS,
    // biome-ignore lint/style/noProcessEnv: 環境変数はこのファイルでだけ読む
    GOOGLE_VERTEX_PROJECT: process.env.GOOGLE_VERTEX_PROJECT,
    // biome-ignore lint/style/noProcessEnv: 環境変数はこのファイルでだけ読む
    GOOGLE_VERTEX_LOCATION: process.env.GOOGLE_VERTEX_LOCATION,
    // biome-ignore lint/style/noProcessEnv: 環境変数はこのファイルでだけ読む
    GEMINI_CHAT_MODEL: process.env.GEMINI_CHAT_MODEL,
    // biome-ignore lint/style/noProcessEnv: 環境変数はこのファイルでだけ読む
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
    // biome-ignore lint/style/noProcessEnv: 環境変数はこのファイルでだけ読む
    STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET,
    // biome-ignore lint/style/noProcessEnv: 環境変数はこのファイルでだけ読む
    STRIPE_PRICE_ID: process.env.STRIPE_PRICE_ID,
  });
}
