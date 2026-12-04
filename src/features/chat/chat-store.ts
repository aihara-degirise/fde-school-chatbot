import { isTextUIPart, type UIMessage } from "ai";
import type { Json } from "@/lib/database.types";
import { createSupabaseServerClient } from "@/lib/supabase";
import { CONVERSATION_LIST_LIMIT, CONVERSATION_TITLE_MAX } from "./constants";

/**
 * 会話履歴の保存先（Supabase）。サーバー専用：route.ts と Server Component からだけ import する。
 * テーブルの設計は docs/DATA_MODEL.md。
 */

export type StoredRole = "user" | "assistant";

export type ConversationSummary = {
  id: string;
  title: string;
  updatedAt: string;
};

/** 発言の本文（text パーツをつないだもの） */
export const getMessageText = (message: UIMessage) =>
  message.parts
    .filter(isTextUIPart)
    .map((part) => part.text)
    .join("");

/** 一覧に出す会話の名前。最初の質問の先頭を 1 行にして切り詰める */
export const toConversationTitle = (text: string) => {
  const line = text.replace(/\s+/g, " ").trim();
  if (line === "") return "新しい会話";
  return line.length > CONVERSATION_TITLE_MAX
    ? `${line.slice(0, CONVERSATION_TITLE_MAX)}…`
    : line;
};

/** 会話の発言を古い順に読む。会話がまだ無ければ空 */
export async function loadMessages(
  conversationId: string,
): Promise<UIMessage[]> {
  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase
    .from("messages")
    .select("id, role, parts")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });
  if (error) throw error;

  // 形の検証は route.ts で AI に渡す前に validateUIMessages で行う。画面は text パーツだけを表示する
  return data.map((row) => ({
    id: row.id,
    role: row.role,
    parts: row.parts as unknown as UIMessage["parts"],
  }));
}

/**
 * 発言を 1 件保存する。会話が無ければ（最初の発言なら）その本文から名前を付けて作る。
 * 同じ id の発言がすでにあれば何もしない（送り直しで二重にしない）。
 */
export async function saveMessage(
  conversationId: string,
  message: UIMessage & { role: StoredRole },
): Promise<void> {
  const supabase = createSupabaseServerClient();

  const conversation = await supabase.from("conversations").upsert(
    {
      id: conversationId,
      title: toConversationTitle(getMessageText(message)),
    },
    { onConflict: "id", ignoreDuplicates: true },
  );
  if (conversation.error) throw conversation.error;

  const saved = await supabase.from("messages").upsert(
    {
      id: message.id,
      conversation_id: conversationId,
      role: message.role,
      parts: message.parts as unknown as Json,
    },
    { onConflict: "id", ignoreDuplicates: true },
  );
  if (saved.error) throw saved.error;
}

/** 会話の一覧（最後に発言があった順） */
export async function listConversations(): Promise<ConversationSummary[]> {
  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase
    .from("conversations")
    .select("id, title, updated_at")
    .order("updated_at", { ascending: false })
    .limit(CONVERSATION_LIST_LIMIT);
  if (error) throw error;

  return data.map((row) => ({
    id: row.id,
    title: row.title,
    updatedAt: row.updated_at,
  }));
}
