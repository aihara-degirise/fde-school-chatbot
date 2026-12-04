import { z } from "zod";

/** チャットの回答に使う Gemini のモデルの既定（社内のキー中継で使えるもの。ADR-0006） */
export const DEFAULT_GEMINI_CHAT_MODEL = "gemini-4-hydrogen";

// 空文字は「未設定」として扱う
const optionalString = z.preprocess(
  (value) =>
    typeof value === "string" && value.trim() !== "" ? value : undefined,
  z.string().optional(),
);

const serverEnvSchema = z.object({
  SUPABASE_URL: optionalString,
  SUPABASE_SECRET_KEY: optionalString,
  GOOGLE_GEMINI_BASE_URL: optionalString,
  GEMINI_API_KEY: optionalString,
  GEMINI_CHAT_MODEL: optionalString.transform(
    (value) => value ?? DEFAULT_GEMINI_CHAT_MODEL,
  ),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

/**
 * サーバー専用の環境変数。Route Handler の中でだけ呼ぶ（クライアントから import しない）。
 * ビルド時にキーが無くても落ちないよう、モジュールの読み込み時ではなく呼び出し時に読む。
 */
export function getServerEnv(): ServerEnv {
  return serverEnvSchema.parse({
    // biome-ignore lint/style/noProcessEnv: 環境変数はこのファイルでだけ読む
    SUPABASE_URL: process.env.SUPABASE_URL,
    // biome-ignore lint/style/noProcessEnv: 環境変数はこのファイルでだけ読む
    SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
    // biome-ignore lint/style/noProcessEnv: 環境変数はこのファイルでだけ読む
    GOOGLE_GEMINI_BASE_URL: process.env.GOOGLE_GEMINI_BASE_URL,
    // biome-ignore lint/style/noProcessEnv: 環境変数はこのファイルでだけ読む
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    // biome-ignore lint/style/noProcessEnv: 環境変数はこのファイルでだけ読む
    GEMINI_CHAT_MODEL: process.env.GEMINI_CHAT_MODEL,
  });
}
