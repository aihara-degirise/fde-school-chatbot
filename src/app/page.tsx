import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AppShell, LoadingNotice } from "@/features/chat/components/app-shell";

/**
 * 新しい会話：ID を採番して /c/[id] に移る。会話の行は最初の発言を保存するときに作る
 * （開いただけの空の会話を一覧に残さない）。
 */
async function NewConversation(): Promise<never> {
  // 採番はリクエストごとに行う（ビルド時に 1 つの ID に固定しない）
  await connection();
  redirect(`/c/${crypto.randomUUID()}`);
}

export default function Home() {
  return (
    <AppShell>
      <Suspense fallback={<LoadingNotice />}>
        <NewConversation />
      </Suspense>
    </AppShell>
  );
}
