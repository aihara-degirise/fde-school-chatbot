/** ログイン画面の URL。ログインしていない人はここに移す */
export const LOGIN_PATH = "/login";

/** Google から戻ってくる URL（Supabase の Redirect URLs に登録する） */
export const AUTH_CALLBACK_PATH = "/auth/callback";

/** ログインした後に開く画面 */
export const AFTER_LOGIN_PATH = "/";

/**
 * ログイン画面の `?error=` に付けるコード。中身（Supabase や Google の応答）は画面に出さない。
 * - domain：許可していないドメインのアカウント
 * - failed：取り消した・時間切れ・設定の不備など、それ以外のすべて
 */
export const LOGIN_ERROR_CODES = ["domain", "failed"] as const;

export type LoginErrorCode = (typeof LOGIN_ERROR_CODES)[number];

export function isLoginErrorCode(value: unknown): value is LoginErrorCode {
  return LOGIN_ERROR_CODES.some((code) => code === value);
}

export const LOGIN_ERROR_MESSAGES: Record<LoginErrorCode, string> = {
  domain:
    "このアカウントではログインできません。サンプル商事の Google アカウントでログインしてください。",
  failed: "ログインできませんでした。もう一度お試しください。",
};
