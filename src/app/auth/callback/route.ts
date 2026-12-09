import { NextResponse } from "next/server";
import { completeSignIn } from "@/features/auth/callback";
import { AFTER_LOGIN_PATH, LOGIN_PATH } from "@/features/auth/constants";

/**
 * Google でのログインから戻ってくる所（Supabase の Redirect URLs に登録する）。
 * 戻り先は固定にする（?next= などで外のサイトに飛ばされないように）。
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const result = await completeSignIn(url.searchParams.get("code"));
  const destination =
    result === "ok" ? AFTER_LOGIN_PATH : `${LOGIN_PATH}?error=${result}`;
  // 戻り先は相対パスにする。standalone（Cloud Run）では request.url のホストが 0.0.0.0:8080 になり、
  // ブラウザから見た URL と違うため（ADR-0012）。ブラウザは今開いている URL を基準に解決する。
  // NextResponse にする（Response.redirect は絶対 URL が要り、ヘッダーも変えられずセッションの Cookie を足せない）
  return new NextResponse(null, {
    status: 303,
    headers: { Location: destination },
  });
}
