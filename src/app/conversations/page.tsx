import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import {
  type ConversationSummary,
  listConversations,
} from "@/features/chat/chat-store";
import { AppShell, LoadingNotice } from "@/features/chat/components/app-shell";
import { ConversationList } from "@/features/chat/components/conversation-list";
import { StorageErrorNotice } from "@/features/chat/components/storage-error-notice";

export const metadata: Metadata = {
  title: "会話の履歴 | 社内ヘルプチャット | サンプル商事",
};

async function Conversations() {
  // 一覧は開くたびに最新を読む（ビルド時の内容に固定しない）
  await connection();

  let conversations: ConversationSummary[];
  try {
    conversations = await listConversations();
  } catch (error) {
    console.error("[conversations]", error);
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
          {/* いまはログインが無く、履歴は社員全員で共通（docs/decisions/0003-supabase-conversation-history.md） */}
          <p className="mt-1 mb-4 text-xs text-muted">
            履歴は社員全員が見られます。個人情報やパスワードは入力しないでください。
          </p>
          <Suspense fallback={<LoadingNotice />}>
            <Conversations />
          </Suspense>
        </div>
      </div>
    </AppShell>
  );
}
