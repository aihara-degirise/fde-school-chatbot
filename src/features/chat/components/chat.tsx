"use client";

import { MessageCircleQuestion } from "lucide-react";
import { useEffect, useRef } from "react";
import { useChat } from "../use-chat";
import { ChatInput } from "./chat-input";
import { FaqButtons } from "./faq-buttons";
import { MessageBubble, TypingIndicator } from "./message-bubble";

export function Chat() {
  const { messages, isReplying, send } = useChat();
  const scrollRef = useRef<HTMLDivElement>(null);
  const isEmpty = messages.length === 0;

  // 新しい発言が増えたら一番下までスクロールする
  // biome-ignore lint/correctness/useExhaustiveDependencies: 件数と返信中の変化をきっかけに動かす
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, isReplying]);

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
              <FaqButtons onSelect={send} />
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
              {isReplying && <TypingIndicator />}
            </ul>
          )}
        </div>
      </div>

      <footer className="shrink-0 border-t border-line bg-background/95 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
        <div className="mx-auto w-full max-w-3xl px-4">
          <ChatInput onSend={send} />
        </div>
      </footer>
    </>
  );
}
