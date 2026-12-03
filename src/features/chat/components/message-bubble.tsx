import { clsx } from "clsx";
import { Bot, TriangleAlert } from "lucide-react";
import type { ChatMessage } from "../types";

export function BotAvatar() {
  return (
    <span
      aria-hidden="true"
      className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand"
    >
      <Bot className="size-5" />
    </span>
  );
}

export function MessageBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === "user";

  return (
    <li
      className={clsx(
        "flex items-end gap-2",
        isUser ? "justify-end" : "justify-start",
      )}
    >
      {!isUser && <BotAvatar />}
      <div
        className={clsx(
          "max-w-[80%] whitespace-pre-wrap break-words px-4 py-2.5 text-[15px] leading-relaxed sm:max-w-[70%]",
          isUser
            ? "rounded-2xl rounded-br-sm bg-brand text-white"
            : "rounded-2xl rounded-bl-sm border border-line bg-surface text-foreground",
        )}
      >
        <span className="sr-only">
          {isUser ? "あなた：" : "ヘルプボット："}
        </span>
        {message.content}
      </div>
    </li>
  );
}

export function TypingIndicator() {
  return (
    <li className="flex items-end gap-2">
      <BotAvatar />
      <div
        role="status"
        className="flex items-center gap-1 rounded-2xl rounded-bl-sm border border-line bg-surface px-4 py-3.5"
      >
        <span className="sr-only">ヘルプボットが入力中です</span>
        {[0, 150, 300].map((delay) => (
          <span
            key={delay}
            aria-hidden="true"
            className="size-1.5 animate-bounce rounded-full bg-muted motion-reduce:animate-none"
            style={{ animationDelay: `${delay}ms` }}
          />
        ))}
      </div>
    </li>
  );
}

export function ErrorNotice({ message }: { message: string }) {
  return (
    <li className="flex items-end gap-2">
      <BotAvatar />
      <div
        role="alert"
        className="flex max-w-[80%] items-start gap-2 rounded-2xl rounded-bl-sm border border-danger/40 bg-danger-soft px-4 py-2.5 text-[15px] leading-relaxed text-foreground sm:max-w-[70%]"
      >
        <TriangleAlert
          aria-hidden="true"
          className="mt-1 size-4 shrink-0 text-danger"
        />
        <p>{message}</p>
      </div>
    </li>
  );
}
