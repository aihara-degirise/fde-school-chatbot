import { ChevronRight, MessageSquareText } from "lucide-react";
import Link from "next/link";
import type { ConversationSummary } from "../chat-store";

const dateFormat = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** 会話の一覧（新しい順）。押すとその会話の続きを開く */
export function ConversationList({
  conversations,
}: {
  conversations: ConversationSummary[];
}) {
  if (conversations.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-muted">
        まだ会話がありません。
      </p>
    );
  }

  return (
    <ul className="flex flex-col gap-2">
      {conversations.map((conversation) => (
        <li key={conversation.id}>
          <Link
            href={`/c/${conversation.id}`}
            // 一覧の全件を先読みすると、そのたびに DB を読みに行く。開くときに最新を読む
            prefetch={false}
            className="flex min-h-14 items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 transition-colors hover:border-brand hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            <MessageSquareText
              aria-hidden="true"
              className="size-5 shrink-0 text-brand"
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-foreground">
                {conversation.title}
              </span>
              <time
                dateTime={conversation.updatedAt}
                className="block text-xs text-muted"
              >
                {dateFormat.format(new Date(conversation.updatedAt))}
              </time>
            </span>
            <ChevronRight
              aria-hidden="true"
              className="size-4 shrink-0 text-muted"
            />
          </Link>
        </li>
      ))}
    </ul>
  );
}
