import { z } from "zod";

/** 既定は OpenRouter の無料モデルのルーター（その時点で使える無料モデルを自動で選ぶ） */
export const DEFAULT_OPENROUTER_MODEL = "openrouter/free";

// 空文字は「未設定」として扱う
const optionalString = z.preprocess(
  (value) =>
    typeof value === "string" && value.trim() !== "" ? value : undefined,
  z.string().optional(),
);

const serverEnvSchema = z.object({
  OPENROUTER_API_KEY: optionalString,
  OPENROUTER_MODEL: optionalString.transform(
    (value) => value ?? DEFAULT_OPENROUTER_MODEL,
  ),
  SUPABASE_URL: optionalString,
  SUPABASE_SECRET_KEY: optionalString,
  GOOGLE_GEMINI_BASE_URL: optionalString,
  GEMINI_API_KEY: optionalString,
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

/**
 * サーバー専用の環境変数。Route Handler の中でだけ呼ぶ（クライアントから import しない）。
 * ビルド時にキーが無くても落ちないよう、モジュールの読み込み時ではなく呼び出し時に読む。
 */
export function getServerEnv(): ServerEnv {
  return serverEnvSchema.parse({
    // biome-ignore lint/style/noProcessEnv: 環境変数はこのファイルでだけ読む
    OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
    // biome-ignore lint/style/noProcessEnv: 環境変数はこのファイルでだけ読む
    OPENROUTER_MODEL: process.env.OPENROUTER_MODEL,
    // biome-ignore lint/style/noProcessEnv: 環境変数はこのファイルでだけ読む
    SUPABASE_URL: process.env.SUPABASE_URL,
    // biome-ignore lint/style/noProcessEnv: 環境変数はこのファイルでだけ読む
    SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
    // biome-ignore lint/style/noProcessEnv: 環境変数はこのファイルでだけ読む
    GOOGLE_GEMINI_BASE_URL: process.env.GOOGLE_GEMINI_BASE_URL,
    // biome-ignore lint/style/noProcessEnv: 環境変数はこのファイルでだけ読む
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  });
}
