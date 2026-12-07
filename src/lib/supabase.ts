import { type CookieMethodsServer, createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { getServerEnv } from "@/env";
import type { Database } from "./database.types";

export class SupabaseNotConfiguredError extends Error {
  constructor() {
    super(
      "SUPABASE_URL・SUPABASE_SECRET_KEY・SUPABASE_PUBLISHABLE_KEY のどれかが設定されていない",
    );
    this.name = "SupabaseNotConfiguredError";
  }
}

/**
 * サーバー専用の Supabase クライアント（secret key で RLS を通らずに読み書きする）。
 * Route Handler・Server Component からだけ呼ぶ。クライアントから import しない。
 * ログインした人の確認は createSupabaseAuthClient で行い、このクライアントはセッションを持たない。
 */
export function createSupabaseServerClient() {
  const env = getServerEnv();
  if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) {
    throw new SupabaseNotConfiguredError();
  }
  return createClient<Database>(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * ログイン（Supabase Auth）用のクライアント。セッションは Cookie に置く（@supabase/ssr）。
 * publishable key を使うが、サーバー（proxy・Server Action・Route Handler・Server Component）からだけ呼び、
 * ブラウザには渡さない。DB の読み書きには使わない（createSupabaseServerClient を使う）。
 * Cookie の読み書きは呼び出し元に合わせて渡す（proxy は request/response、それ以外は next/headers）。
 */
export function createSupabaseAuthClient(cookies: CookieMethodsServer) {
  const env = getServerEnv();
  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) {
    throw new SupabaseNotConfiguredError();
  }
  return createServerClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, {
    cookies,
    auth: { flowType: "pkce" },
  });
}
