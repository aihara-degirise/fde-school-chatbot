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
  // NextResponse にする（Response.redirect のヘッダーは変えられず、セッションの Cookie を足せない）
  return NextResponse.redirect(new URL(destination, url.origin), 303);
}
