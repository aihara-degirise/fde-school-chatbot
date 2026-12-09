import { getServerEnv } from "@/env";
import { reportError } from "@/lib/report-error";
import type { LoginErrorCode } from "./constants";
import { isAllowedEmail } from "./email";
import { createAuthClientFromCookies } from "./session";

const logError = (error: unknown) => {
  reportError("auth/callback", error);
};

/**
 * Google から戻ってきたコードをセッションに替える。サーバー専用（/auth/callback から呼ぶ）。
 * 許可していないドメインのアカウントなら、すぐにログアウトして "domain" を返す。
 */
export async function completeSignIn(
  code: string | null,
): Promise<"ok" | LoginErrorCode> {
  // Google の画面で取り消したときなどは code が無く、?error=... で戻ってくる
  if (!code) return "failed";

  try {
    const supabase = await createAuthClientFromCookies();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) throw error;

    if (isAllowedEmail(data.user.email, getServerEnv().ALLOWED_EMAIL_DOMAINS)) {
      return "ok";
    }
    // 社外のアカウントのセッションを残さない（Supabase のユーザーは作られるが、何も読み書きできない）
    const { error: signOutError } = await supabase.auth.signOut({
      scope: "local",
    });
    if (signOutError) logError(signOutError);
    return "domain";
  } catch (error) {
    logError(error);
    return "failed";
  }
}
