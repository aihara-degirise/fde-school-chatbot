import { type NextRequest, NextResponse } from "next/server";
import {
  AFTER_LOGIN_PATH,
  AUTH_CALLBACK_PATH,
  LOGIN_PATH,
} from "@/features/auth/constants";
import {
  updateSession,
  withSessionCookies,
} from "@/features/auth/proxy-session";
import { STRIPE_WEBHOOK_PATH } from "@/features/billing/constants";

/**
 * すべての画面と API の前で、ログインを確かめる（ADR-0008）。
 * - セッションの Cookie を更新する（Server Component は Cookie を書けないため）
 * - ログインしていなければ、画面はログイン画面へ移し、API は 401（本文はエラーコードだけ）を返す
 * ページ・API でも getCurrentUser で確かめ直す。ここは入口の振り分けで、守りはそちら
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  // Stripe の Webhook はログインしていない Stripe から届く。セッションは見ずに通し、
  // route.ts で署名を確かめる（ADR-0009）
  if (pathname === STRIPE_WEBHOOK_PATH) return NextResponse.next();
  const { response, isSignedIn } = await updateSession(request);

  if (pathname === LOGIN_PATH) {
    // ログイン済みでログイン画面を開いたら、チャットに移す
    return isSignedIn
      ? withSessionCookies(
          NextResponse.redirect(new URL(AFTER_LOGIN_PATH, request.url)),
          response,
        )
      : response;
  }
  // Server Action（ログイン・ログアウト）は移動させずに通す。リダイレクトで返すと、
  // セッションが切れた後のログアウトなどが失敗する。Server Action の中で必ず本人を確かめること
  const isServerAction = request.headers.has("next-action");
  if (isSignedIn || isServerAction || pathname === AUTH_CALLBACK_PATH) {
    return response;
  }

  if (pathname.startsWith("/api/")) {
    return withSessionCookies(
      new NextResponse("unauthenticated", { status: 401 }),
      response,
    );
  }
  return withSessionCookies(
    NextResponse.redirect(new URL(LOGIN_PATH, request.url)),
    response,
  );
}

export const config = {
  matcher: [
    // 静的なファイル・画像の最適化・favicon などは通す（ログイン画面の CSS・JS も読めなくなるため）
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|txt|xml|webmanifest)$).*)",
  ],
};
