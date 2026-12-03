"use client";

import { useChat as useAiChat } from "@ai-sdk/react";
import { isTextUIPart, type UIMessage } from "ai";
import { CHAT_ERROR_MESSAGES } from "./constants";
import { isChatErrorCode } from "./error-code";
import type { ChatMessage } from "./types";

const toChatMessage = (message: UIMessage): ChatMessage => ({
  id: message.id,
  role: message.role === "user" ? "user" : "bot",
  content: message.parts
    .filter(isTextUIPart)
    .map((part) => part.text)
    .join(""),
});

/**
 * サーバーはエラーコードだけを返す（route.ts）。知らない文字列は通信の失敗など
 * ブラウザ側のエラーなので、中身は出さずに通信エラーの案内にする。
 */
const toErrorMessage = (error: Error) =>
  isChatErrorCode(error.message)
    ? CHAT_ERROR_MESSAGES[error.message]
    : CHAT_ERROR_MESSAGES.network;

/**
 * 会話の状態と送信。/api/chat（OpenRouter）の返事をストリーミングで受け取り、
 * 届いた分から messages に反映する。画面側はこのフックの戻り値だけに依存する。
 */
export function useChat() {
  const { messages, sendMessage, status, error } = useAiChat();
  const isReplying = status === "submitted" || status === "streaming";

  // 最初の文字が届くまでは空の吹き出しを出さず、入力中の表示にする
  const chatMessages = messages
    .map(toChatMessage)
    .filter((message) => message.role === "user" || message.content !== "");
  const isWaiting = isReplying && chatMessages.at(-1)?.role !== "bot";

  /** 空白だけの入力と、返事の途中の送信は受け付けない。送れたら true を返す。 */
  const send = (text: string): boolean => {
    const content = text.trim();
    if (!content || isReplying) return false;
    void sendMessage({ text: content });
    return true;
  };

  return {
    messages: chatMessages,
    isReplying,
    isWaiting,
    errorMessage: error ? toErrorMessage(error) : undefined,
    send,
  };
}
