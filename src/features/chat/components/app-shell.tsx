import { History, LogOut, MessagesSquare, SquarePen } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { signOut } from "@/features/auth/actions";

const navLinkClass =
  "flex size-11 items-center justify-center rounded-xl text-muted transition-colors hover:bg-brand-soft hover:text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

/**
 * 全画面で共通のヘッダー（タイトルと「新しい会話」「履歴」「ログアウト」）と本文の枠。
 * ログイン画面（isSignedIn=false）では操作を出さない。
 * ヘッダーはセッションを読まない（静的に配信する）。ログインしていない人は proxy.ts がログイン画面へ移す
 */
export function AppShell({
  children,
  isSignedIn = true,
}: {
  children: ReactNode;
  isSignedIn?: boolean;
}) {
  return (
    <div className="flex h-dvh flex-col">
      <header className="shrink-0 border-b border-line bg-surface pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex w-full max-w-3xl items-center gap-3 px-4 py-2 sm:py-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
            <MessagesSquare aria-hidden="true" className="size-5" />
          </span>
          <div className="min-w-0 flex-1 space-y-0.5 leading-tight">
            <h1 className="text-base font-bold text-foreground">
              社内ヘルプチャット
            </h1>
            <p className="text-xs text-muted">サンプル商事</p>
          </div>
          {isSignedIn && (
            <nav
              aria-label="会話の操作"
              className="flex shrink-0 items-center gap-1"
            >
              {/* 開くたびに新しい ID を採番するので、先読みした結果を使い回さない */}
              <Link
                href="/"
                prefetch={false}
                aria-label="新しい会話"
                title="新しい会話"
                className={navLinkClass}
              >
                <SquarePen aria-hidden="true" className="size-5" />
              </Link>
              <Link
                href="/conversations"
                aria-label="会話の履歴"
                title="会話の履歴"
                className={navLinkClass}
              >
                <History aria-hidden="true" className="size-5" />
              </Link>
              <form action={signOut}>
                <button
                  type="submit"
                  aria-label="ログアウト"
                  title="ログアウト"
                  className={navLinkClass}
                >
                  <LogOut aria-hidden="true" className="size-5" />
                </button>
              </form>
            </nav>
          )}
        </div>
      </header>
      <main className="flex min-h-0 flex-1 flex-col">{children}</main>
    </div>
  );
}

/** 読み込み中の表示（Suspense の fallback） */
export function LoadingNotice() {
  return (
    <p role="status" className="py-10 text-center text-sm text-muted">
      読み込み中…
    </p>
  );
}
