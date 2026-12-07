import { isTextUIPart, type UIMessage } from "ai";
import type { Json } from "@/lib/database.types";
import { createSupabaseServerClient } from "@/lib/supabase";
import { CONVERSATION_LIST_LIMIT, CONVERSATION_TITLE_MAX } from "./constants";

/**
 * 会話履歴の保存先（Supabase）。サーバー専用：route.ts と Server Component からだけ import する。
 * テーブルの設計は docs/DATA_MODEL.md。
 */

export type StoredRole = "user" | "assistant";

/** 会話が別の人のもの（またはログイン前の持ち主のいない会話）。画面では「見つからない」として扱う */
export class ConversationNotOwnedError extends Error {
  constructor() {
    super("会話の持ち主ではない");
    this.name = "ConversationNotOwnedError";
  }
}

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
  // 絵文字などを途中で切らないよう、UTF-16 の単位ではなく文字（コードポイント）で数える
  const chars = Array.from(line);
  return chars.length > CONVERSATION_TITLE_MAX
    ? `${chars.slice(0, CONVERSATION_TITLE_MAX).join("")}…`
    : line;
};

/**
 * userId の会話の発言を古い順に読む。会話がまだ無ければ空。
 * 会話が別の人のもの（持ち主のいない会話を含む）なら ConversationNotOwnedError を投げる。
 * limit を渡すと直近の limit 件だけを読む（AI に渡す分だけ読む）。
 * 形の検証はしない（route.ts で AI に渡す前に検証する。画面は text パーツだけを表示する）。
 */
export async function loadMessages(
  conversationId: string,
  userId: string,
  { limit }: { limit?: number } = {},
): Promise<UIMessage[]> {
  const supabase = createSupabaseServerClient();
  const { data: conversation, error: conversationError } = await supabase
    .from("conversations")
    .select("user_id")
    .eq("id", conversationId)
    .maybeSingle();
  if (conversationError) throw conversationError;
  if (!conversation) return [];
  if (conversation.user_id !== userId) throw new ConversationNotOwnedError();

  let query = supabase
    .from("messages")
    .select("id, role, parts")
    .eq("conversation_id", conversationId)
    // 新しい順に読んで limit 件で切り、あとで古い順に戻す
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });
  if (limit !== undefined) query = query.limit(limit);
  const { data, error } = await query;
  if (error) throw error;

  return data.reverse().map((row) => ({
    id: row.id,
    role: row.role,
    parts: row.parts as unknown as UIMessage["parts"],
  }));
}

/**
 * 発言を 1 件保存する。会話が無ければ（最初の発言なら）userId の会話として、その本文から名前を付けて作る。
 * 会話と発言は DB の関数（save_message）で 1 つのトランザクションにまとめて書く。
 * 会話が別の人のものなら DB が例外を出す（読み込みの確認の後に作られた場合も書き込ませない）。
 * 同じ会話に同じ id の発言がすでにあれば何もしない（送り直しで二重にしない）。
 */
export async function saveMessage(
  conversationId: string,
  userId: string,
  message: UIMessage & { role: StoredRole },
): Promise<void> {
  const supabase = createSupabaseServerClient();
  const { error } = await supabase.rpc("save_message", {
    p_conversation_id: conversationId,
    p_user_id: userId,
    p_title: toConversationTitle(getMessageText(message)),
    p_id: message.id,
    p_role: message.role,
    p_parts: message.parts as unknown as Json,
  });
  // 持ち主の違う会話への書き込みは DB が 42501 で断る（読んで確かめた後に作られた場合）
  if (error?.code === "42501") throw new ConversationNotOwnedError();
  if (error) throw error;
}

/** userId の会話の一覧（最後に発言があった順） */
export async function listConversations(
  userId: string,
): Promise<ConversationSummary[]> {
  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase
    .from("conversations")
    .select("id, title, updated_at")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(CONVERSATION_LIST_LIMIT);
  if (error) throw error;

  return data.map((row) => ({
    id: row.id,
    title: row.title,
    updatedAt: row.updated_at,
  }));
}
