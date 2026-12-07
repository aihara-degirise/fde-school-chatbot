import { LogIn, TriangleAlert } from "lucide-react";
import { signInWithGoogle } from "../actions";
import { LOGIN_ERROR_MESSAGES, type LoginErrorCode } from "../constants";
import { PendingSubmitButton } from "./pending-submit-button";

/** ログイン画面の本文。エラーは決まった日本語の案内だけを出す */
export function LoginPanel({ error }: { error: LoginErrorCode | null }) {
  return (
    <div className="mx-auto flex w-full max-w-sm flex-col items-center gap-6 px-4 py-12 text-center">
      <div className="space-y-2">
        <h2 className="text-lg font-bold text-foreground">ログイン</h2>
        <p className="text-sm text-muted">
          サンプル商事の Google アカウントでログインしてください。
        </p>
      </div>
      {error && (
        <div
          role="alert"
          className="flex w-full items-start gap-2 rounded-xl border border-danger/40 bg-danger-soft px-4 py-3 text-left text-sm leading-relaxed text-foreground"
        >
          <TriangleAlert
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-danger"
          />
          <p>{LOGIN_ERROR_MESSAGES[error]}</p>
        </div>
      )}
      <form action={signInWithGoogle} className="w-full">
        <PendingSubmitButton className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 text-base font-medium text-white transition-colors hover:bg-brand-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-wait disabled:opacity-60">
          <LogIn aria-hidden="true" className="size-5" />
          Google でログイン
        </PendingSubmitButton>
      </form>
    </div>
  );
}
