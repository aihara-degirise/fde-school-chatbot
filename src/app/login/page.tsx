import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginPanel } from "@/features/auth/components/login-panel";
import { isLoginErrorCode } from "@/features/auth/constants";
import { AppShell } from "@/features/chat/components/app-shell";

export const metadata: Metadata = {
  title: "ログイン | 社内ヘルプチャット | サンプル商事",
};

/** ?error= のコードを読んで案内を出す（知らない値は無視する） */
async function LoginWithError({
  searchParams,
}: {
  searchParams: PageProps<"/login">["searchParams"];
}) {
  const { error } = await searchParams;
  return <LoginPanel error={isLoginErrorCode(error) ? error : null} />;
}

/** ログイン画面。ログイン済みなら proxy.ts がチャットに移す */
export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <AppShell isSignedIn={false}>
      {/* searchParams はリクエストごとの値なので Suspense の中で読む。待つ間もボタンは出しておく */}
      <Suspense fallback={<LoginPanel error={null} />}>
        <LoginWithError searchParams={searchParams} />
      </Suspense>
    </AppShell>
  );
}
