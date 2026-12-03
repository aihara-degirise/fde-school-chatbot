"use client";

import { useEffect, useRef, useState } from "react";
import { BOT_REPLY_DELAY_MS, BOT_SAMPLE_REPLY } from "./constants";
import type { ChatMessage } from "./types";

/**
 * チャットの会話をクライアントのメモリだけで持つ。
 * 外部 API は呼ばず、送信から BOT_REPLY_DELAY_MS 後に見本の返事を足す。
 */
export function useChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pendingReplies, setPendingReplies] = useState(0);
  const nextId = useRef(0);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const active = timers.current;
    return () => {
      for (const timer of active) clearTimeout(timer);
      active.clear();
    };
  }, []);

  // crypto.randomUUID は http の LAN アドレス（スマホ実機確認）では使えないため連番にする
  const createId = () => `msg-${nextId.current++}`;

  /** 空白だけの入力は送らない。送れたら true を返す。 */
  const send = (text: string): boolean => {
    const content = text.trim();
    if (!content) return false;

    setMessages((prev) => [...prev, { id: createId(), role: "user", content }]);
    setPendingReplies((n) => n + 1);

    const timer = setTimeout(() => {
      timers.current.delete(timer);
      setMessages((prev) => [
        ...prev,
        { id: createId(), role: "bot", content: BOT_SAMPLE_REPLY },
      ]);
      setPendingReplies((n) => n - 1);
    }, BOT_REPLY_DELAY_MS);
    timers.current.add(timer);

    return true;
  };

  return { messages, isReplying: pendingReplies > 0, send };
}
