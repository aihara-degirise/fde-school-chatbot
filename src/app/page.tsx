import { MessagesSquare } from "lucide-react";
import { Chat } from "@/features/chat/components/chat";

export default function Home() {
  return (
    <div className="flex h-dvh flex-col">
      <header className="shrink-0 border-b border-line bg-surface pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-14 w-full max-w-3xl items-center gap-3 px-4">
          <MessagesSquare aria-hidden="true" className="size-6 text-brand" />
          <div className="leading-tight">
            <h1 className="text-base font-bold text-foreground">
              社内ヘルプチャット
            </h1>
            <p className="text-xs text-muted">サンプル商事</p>
          </div>
        </div>
      </header>
      <main className="flex min-h-0 flex-1 flex-col">
        <Chat />
      </main>
    </div>
  );
}
