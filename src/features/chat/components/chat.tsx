"use client";

import type { UIMessage } from "ai";
import { MessageCircleQuestion } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { QuotaStatus } from "@/features/billing/components/quota-status";
import type { QuestionUsage } from "@/features/billing/plan";
import { useChat } from "../use-chat";
import { ChatInput } from "./chat-input";
import { FaqButtons } from "./faq-buttons";
import { ErrorNotice, MessageBubble, TypingIndicator } from "./message-bubble";

type ChatProps = {
  conversationId: string;
  /** サーバー（DB）から読んだ、これまでの発言。そのまま useChat に渡す */
  initialMessages: UIMessage[];
  /** ページを開いたときのプランと今日の質問回数。読めなかったら null（表示しない） */
  initialUsage: QuestionUsage | null;
};

export function Chat({
  conversationId,
  initialMessages,
  initialUsage,
}: ChatProps) {
  const {
    messages,
    isReplying,
    isWaiting,
    errorMessage,
    isQuotaExceeded,
    send,
  } = useChat({
    conversationId,
    initialMessages,
  });
  // ページを開いた後に送った回数。残りの表示に足す（正しい数はサーバーが数える）
  const [sentCount, setSentCount] = useState(0);
  const usage = initialUsage && {
    ...initialUsage,
    used: isQuotaExceeded ? initialUsage.limit : initialUsage.used + sentCount,
  };

  const handleSend = (text: string) => {
    const isSent = send(text);
    if (isSent) setSentCount((count) => count + 1);
    return isSent;
  };
  const scrollRef = useRef<HTMLDivElement>(null);
  const isEmpty = messages.length === 0;

  const lastContent = messages.at(-1)?.content;

  // 発言が増えたとき・返事が届いて伸びたときに一番下までスクロールする
  // biome-ignore lint/correctness/useExhaustiveDependencies: 件数・最後の発言・返信中・エラーの変化をきっかけに動かす
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, lastContent, isWaiting, errorMessage]);

  return (
    <>
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto overscroll-contain"
      >
        <div className="mx-auto w-full max-w-3xl px-4 py-6">
          {isEmpty ? (
            <div className="flex flex-col items-center gap-6 pt-4 text-center sm:pt-10">
              <span className="flex size-14 items-center justify-center rounded-2xl bg-brand-soft text-brand">
                <MessageCircleQuestion aria-hidden="true" className="size-8" />
              </span>
              <div className="space-y-1">
                <p className="text-lg font-bold text-foreground">
                  お困りごとはありますか？
                </p>
                <p className="text-sm text-muted">
                  経費・休暇・IT のことなど、気軽に質問してください。
                </p>
              </div>
              <FaqButtons onSelect={handleSend} />
            </div>
          ) : (
            <ul
              role="log"
              aria-label="会話"
              aria-live="polite"
              className="flex flex-col gap-4"
            >
              {messages.map((message) => (
                <MessageBubble key={message.id} message={message} />
              ))}
              {isWaiting && <TypingIndicator />}
              {errorMessage && !isReplying && (
                <ErrorNotice message={errorMessage} />
              )}
            </ul>
          )}
        </div>
      </div>

      <footer className="shrink-0 border-t border-line bg-background/95 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
        <div className="mx-auto w-full max-w-3xl px-4">
          <ChatInput onSend={handleSend} disabled={isReplying} />
          {usage && <QuotaStatus usage={usage} />}
        </div>
      </footer>
    </>
  );
}
