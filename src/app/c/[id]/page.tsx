import type { UIMessage } from "ai";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { LOGIN_PATH } from "@/features/auth/constants";
import { getCurrentUser } from "@/features/auth/session";
import { getQuestionUsage } from "@/features/billing/billing-store";
import type { QuestionUsage } from "@/features/billing/plan";
import {
  ConversationNotOwnedError,
  loadMessages,
} from "@/features/chat/chat-store";
import { AppShell, LoadingNotice } from "@/features/chat/components/app-shell";
import { Chat } from "@/features/chat/components/chat";
import { StorageErrorNotice } from "@/features/chat/components/storage-error-notice";
import { reportError } from "@/lib/report-error";

/**
 * 自分の会話を DB から読んで、続きから話せる画面にする。まだ発言が無い ID は新しい会話。
 * 別の人の会話は、あるかどうかも分からないよう「見つからない」にする
 */
async function ConversationChat({ id }: { id: string }) {
  if (!z.uuid().safeParse(id).success) notFound();
  // proxy.ts でも確かめているが、会話を読む前にここでも確かめる
  const user = await getCurrentUser();
  if (!user) redirect(LOGIN_PATH);

  // 回数は読めなくても会話は出す（表示しないだけ。送信のときにサーバーが数える）
  const usagePromise = getQuestionUsage(user.id).catch(
    (error: unknown): QuestionUsage | null => {
      reportError("c/[id]", error);
      return null;
    },
  );

  let initialMessages: UIMessage[] | "not-owned";
  try {
    initialMessages = await loadMessages(id, user.id);
  } catch (error) {
    if (!(error instanceof ConversationNotOwnedError)) {
      reportError("c/[id]", error);
      return <StorageErrorNotice />;
    }
    initialMessages = "not-owned";
  }
  // notFound() は例外で止めるので、try の外で呼ぶ
  if (initialMessages === "not-owned") notFound();
  const initialUsage = await usagePromise;

  // 会話ごとに状態を分ける（別の会話に移ったら useChat を作り直す）
  return (
    <Chat
      key={id}
      conversationId={id}
      initialMessages={initialMessages}
      initialUsage={initialUsage}
    />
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
