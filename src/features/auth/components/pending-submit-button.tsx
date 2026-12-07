"use client";

import type { ComponentProps } from "react";
import { useFormStatus } from "react-dom";

/**
 * 送信中は押せないボタン（Google の画面に移るまでの二度押しを防ぐ）。
 * フォームの送信状態を読むためだけの末端の Client Component。
 */
export function PendingSubmitButton({
  children,
  ...props
}: Omit<ComponentProps<"button">, "type" | "disabled">) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-busy={pending} {...props}>
      {children}
    </button>
  );
}
