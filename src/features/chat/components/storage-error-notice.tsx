import Link from "next/link";
import { CHAT_ERROR_MESSAGES } from "../constants";
import { ErrorNotice } from "./message-bubble";

/** 会話の読み込みに失敗したときの案内。エラーの中身は出さない */
export function StorageErrorNotice() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col items-center gap-4 px-4 py-10">
      <ul className="w-full">
        <ErrorNotice message={CHAT_ERROR_MESSAGES.storage} />
      </ul>
      <Link
        href="/"
        prefetch={false}
        className="flex min-h-11 items-center rounded-xl border border-line bg-surface px-4 text-sm font-medium text-foreground hover:border-brand hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        新しい会話を始める
      </Link>
    </div>
  );
}
