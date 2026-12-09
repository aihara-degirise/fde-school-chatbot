import * as Sentry from "@sentry/nextjs";
import { cookies } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { cache } from "react";
import { getServerEnv } from "@/env";
import { reportError } from "@/lib/report-error";
import { createSupabaseAuthClient } from "@/lib/supabase";
import { isAllowedEmail } from "./email";

/**
 * ログインした人の確認（Supabase Auth）。サーバー専用：Server Component・Server Action・Route Handler から呼ぶ。
 * proxy.ts でも確かめているが、データを読み書きする所では必ずここでもう一度確かめる（proxy だけに頼らない）。
 */

export type CurrentUser = {
  id: string;
  email: string;
};

/** next/headers の Cookie でセッションを読み書きするクライアント */
export async function createAuthClientFromCookies() {
  const cookieStore = await cookies();
  return createSupabaseAuthClient({
    getAll: () => cookieStore.getAll(),
    setAll: (cookiesToSet) => {
      try {
        for (const { name, value, options } of cookiesToSet) {
          cookieStore.set(name, value, options);
        }
      } catch {
        // Server Component では Cookie を書けない。期限が近いセッションの更新は proxy.ts が行う
      }
    },
  });
}

/** ログインしていない。Sentry に前の人の id が残らないよう消す */
function signedOut(): null {
  Sentry.setUser(null);
  return null;
}

/**
 * ログインしていて、許可したドメインのアカウントなら、その人を返す。それ以外は null。
 * JWT の署名を確かめてから使う（getClaims。Cookie の中身をそのまま信じない）。
 * 1 回のリクエストの中では結果を使い回す。
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  try {
    const supabase = await createAuthClientFromCookies();
    const { data, error } = await supabase.auth.getClaims();
    if (error || !data) return signedOut();
    const { sub, email } = data.claims;
    if (
      !email ||
      !isAllowedEmail(email, getServerEnv().ALLOWED_EMAIL_DOMAINS)
    ) {
      return signedOut();
    }
    // Sentry には id だけを付ける（メールアドレスは送らない。ADR-0010）
    Sentry.setUser({ id: sub });
    return { id: sub, email };
  } catch (error) {
    // 事前描画で cookies() が止められたときなど、Next.js 自身のエラーは握りつぶさない
    unstable_rethrow(error);
    // Supabase の設定が無い・つながらないときは、ログインしていないものとして扱う
    reportError("auth", error);
    return signedOut();
  }
});
