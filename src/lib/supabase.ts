import { createClient } from "@supabase/supabase-js";
import { getServerEnv } from "@/env";
import type { Database } from "./database.types";

export class SupabaseNotConfiguredError extends Error {
  constructor() {
    super("SUPABASE_URL または SUPABASE_SECRET_KEY が設定されていない");
    this.name = "SupabaseNotConfiguredError";
  }
}

/**
 * サーバー専用の Supabase クライアント（secret key で RLS を通らずに読み書きする）。
 * Route Handler・Server Component からだけ呼ぶ。クライアントから import しない。
 * ログインが無いので、セッションは保存しない。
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
