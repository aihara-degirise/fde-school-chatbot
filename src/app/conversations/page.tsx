import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LOGIN_PATH } from "@/features/auth/constants";
import { getCurrentUser } from "@/features/auth/session";
import {
  type ConversationSummary,
  listConversations,
} from "@/features/chat/chat-store";
import { AppShell, LoadingNotice } from "@/features/chat/components/app-shell";
import { ConversationList } from "@/features/chat/components/conversation-list";
import { StorageErrorNotice } from "@/features/chat/components/storage-error-notice";
import { reportError } from "@/lib/report-error";

export const metadata: Metadata = {
  title: "会話の履歴 | 社内ヘルプチャット | サンプル商事",
};

async function Conversations() {
  // Cookie を読むので、一覧は開くたびに最新を読む（ビルド時の内容に固定されない）
  const user = await getCurrentUser();
  if (!user) redirect(LOGIN_PATH);

  let conversations: ConversationSummary[];
  try {
    conversations = await listConversations(user.id);
  } catch (error) {
    reportError("conversations", error);
    return <StorageErrorNotice />;
  }
  return <ConversationList conversations={conversations} />;
}

export default function ConversationsPage() {
  return (
    <AppShell>
      <div className="flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto w-full max-w-3xl px-4 py-6">
          <h2 className="text-base font-bold text-foreground">会話の履歴</h2>
          {/* 履歴はログインした本人だけが見られる（docs/decisions/0008-google-login-supabase-auth.md） */}
          <p className="mt-1 mb-4 text-xs text-muted">
            履歴はあなただけが見られます。パスワードなどの秘密の情報は入力しないでください。
          </p>
          <Suspense fallback={<LoadingNotice />}>
            <Conversations />
          </Suspense>
        </div>
      </div>
    </AppShell>
  );
}
