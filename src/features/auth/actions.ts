"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getServerEnv } from "@/env";
import { reportError } from "@/lib/report-error";
import { AUTH_CALLBACK_PATH, LOGIN_PATH } from "./constants";
import { toHostedDomainHint } from "./email";
import { createAuthClientFromCookies } from "./session";

const logError = (error: unknown) => {
  reportError("auth", error);
};

/**
 * Google でログインを始める。Supabase Auth が作った Google の画面の URL に移る。
 * ブラウザに Supabase のキーを渡さないよう、ログインの開始はサーバーで行う（PKCE の検証用の値は Cookie に置かれる）。
 */
export async function signInWithGoogle(): Promise<never> {
  let url: string;
  try {
    // Server Action の Origin は Next.js が Host と一致するか確かめている
    const origin = (await headers()).get("origin");
    if (!origin) throw new Error("Origin ヘッダーが無い");

    const supabase = await createAuthClientFromCookies();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: new URL(AUTH_CALLBACK_PATH, origin).toString(),
        queryParams: {
          // 複数の Google アカウントを使う人が、毎回どのアカウントか選べるようにする
          prompt: "select_account",
          ...withHostedDomain(getServerEnv().ALLOWED_EMAIL_DOMAINS),
        },
      },
    });
    if (error) throw error;
    url = data.url;
  } catch (error) {
    logError(error);
    redirect(`${LOGIN_PATH}?error=failed`);
  }
  redirect(url);
}

/** ログアウトして、ログイン画面に戻る */
export async function signOut(): Promise<never> {
  try {
    const supabase = await createAuthClientFromCookies();
    // この端末のセッションだけを消す（ほかの端末のログインは残す。通信できなくても Cookie は消える）
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) throw error;
  } catch (error) {
    logError(error);
  }
  redirect(LOGIN_PATH);
}

/** Google の画面に「このドメインのアカウントで」と伝える。最終的な判定は戻ってきた後に行う */
function withHostedDomain(
  allowedDomains: readonly string[],
): Record<string, string> {
  const hd = toHostedDomainHint(allowedDomains);
  return hd ? { hd } : {};
}
