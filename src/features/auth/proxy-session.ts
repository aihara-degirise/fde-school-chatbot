import { type NextRequest, NextResponse } from "next/server";
import { getServerEnv } from "@/env";
import { reportError } from "@/lib/report-error";
import { createSupabaseAuthClient } from "@/lib/supabase";
import { isAllowedEmail } from "./email";

/**
 * proxy.ts 用：セッションを確かめ、期限が近ければ更新した Cookie を response に載せる。
 * Server Component は Cookie を書けないので、更新はここで行う（@supabase/ssr の推奨の形）。
 * isSignedIn は、ログインしていて許可したドメインのアカウントのときだけ true。
 */
export async function updateSession(request: NextRequest): Promise<{
  response: NextResponse;
  isSignedIn: boolean;
}> {
  let response = NextResponse.next({ request });

  try {
    const supabase = createSupabaseAuthClient({
      getAll: () => request.cookies.getAll(),
      setAll: (cookiesToSet, headers) => {
        // この後に描画する Server Component にも新しい Cookie を見せる
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
        // セッションの Cookie を含む応答を CDN などに残させない
        for (const [key, value] of Object.entries(headers)) {
          response.headers.set(key, value);
        }
      },
    });
    // getClaims は JWT の署名を確かめ、期限が切れそうならセッションを更新する（setAll が呼ばれる）
    const { data, error } = await supabase.auth.getClaims();
    const email = data?.claims.email;
    const isSignedIn =
      !error &&
      email !== undefined &&
      isAllowedEmail(email, getServerEnv().ALLOWED_EMAIL_DOMAINS);
    return { response, isSignedIn };
  } catch (error) {
    // Supabase の設定が無い・つながらないときは、ログインしていないものとして扱う
    reportError("proxy", error);
    return { response, isSignedIn: false };
  }
}

/** @supabase/ssr がセッションの Cookie と一緒に付ける、キャッシュさせないためのヘッダー */
const NO_STORE_HEADERS = ["cache-control", "expires", "pragma"] as const;

/** 更新した Cookie とキャッシュの指定を、移動先への応答にも引き継ぐ */
export function withSessionCookies(
  target: NextResponse,
  source: NextResponse,
): NextResponse {
  for (const cookie of source.cookies.getAll()) {
    target.cookies.set(cookie);
  }
  for (const key of NO_STORE_HEADERS) {
    const value = source.headers.get(key);
    if (value) target.headers.set(key, value);
  }
  return target;
}
