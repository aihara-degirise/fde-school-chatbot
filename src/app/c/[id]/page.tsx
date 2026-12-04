import type { UIMessage } from "ai";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { loadMessages } from "@/features/chat/chat-store";
import { AppShell, LoadingNotice } from "@/features/chat/components/app-shell";
import { Chat } from "@/features/chat/components/chat";
import { StorageErrorNotice } from "@/features/chat/components/storage-error-notice";

/** 会話を DB から読んで、続きから話せる画面にする。まだ発言が無い ID は新しい会話 */
async function ConversationChat({ id }: { id: string }) {
  if (!z.uuid().safeParse(id).success) notFound();

  let initialMessages: UIMessage[];
  try {
    initialMessages = await loadMessages(id);
  } catch (error) {
    console.error("[c/[id]]", error);
    return <StorageErrorNotice />;
  }

  // 会話ごとに状態を分ける（別の会話に移ったら useChat を作り直す）
  return (
    <Chat key={id} conversationId={id} initialMessages={initialMessages} />
  );
}

export default function ConversationPage({ params }: PageProps<"/c/[id]">) {
  return (
    <AppShell>
      <Suspense fallback={<LoadingNotice />}>
        {params.then(({ id }) => (
          <ConversationChat id={id} />
        ))}
      </Suspense>
    </AppShell>
  );
}
