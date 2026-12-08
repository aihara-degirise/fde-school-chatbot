import {
  CalendarDays,
  KeyRound,
  type LucideIcon,
  ReceiptText,
  Wifi,
} from "lucide-react";

import type { ChatErrorCode } from "./error-code";

/** AI に渡す会話の上限（直近の件数）。長い会話で費用と待ち時間が増えすぎないようにする */
export const MAX_HISTORY_MESSAGES = 20;

/** 1 回に送れる文字数の上限（履歴は DB に残るので、大きすぎる発言を受け付けない） */
export const MAX_MESSAGE_LENGTH = 2000;

/** 会話の名前（最初の質問の先頭）の最大文字数 */
export const CONVERSATION_TITLE_MAX = 40;

/** 履歴の一覧に出す会話の件数（新しい順） */
export const CONVERSATION_LIST_LIMIT = 50;

/** エラーのときに画面に出す案内。エラーの中身（キーや API の応答）は出さない */
export const CHAT_ERROR_MESSAGES: Record<ChatErrorCode, string> = {
  unauthenticated:
    "ログインの有効期限が切れました。ページを読み込み直して、もう一度ログインしてください。",
  unauthorized:
    "AI に接続できませんでした（API キーが正しくありません）。管理者に設定の確認を依頼してください。",
  rate_limit:
    "いまは利用が集中しているか、利用の上限に達しています。少し時間をおいてから、もう一度送ってください。",
  quota_exceeded:
    "今日質問できる回数の上限に達しました。日本時間の 0 時に回数が戻ります。",
  network:
    "通信エラーが発生しました。ネットワークの接続を確認して、もう一度送ってください。",
  storage:
    "会話の履歴を保存・読み込みできませんでした。少し時間をおいてから、もう一度送ってください。",
  unknown:
    "返事を作れませんでした。少し時間をおいてから、もう一度送ってください。",
};

export type FaqItem = {
  label: string;
  question: string;
  icon: LucideIcon;
};

export const FAQ_ITEMS: readonly FaqItem[] = [
  {
    label: "経費の締め日",
    question: "経費精算の締め日はいつですか？",
    icon: ReceiptText,
  },
  {
    label: "有給の申請",
    question: "有給休暇の申請方法を教えてください",
    icon: CalendarDays,
  },
  {
    label: "パスワード再発行",
    question: "社内システムのパスワードを再発行したいです",
    icon: KeyRound,
  },
  {
    label: "社内Wi-Fi",
    question: "社内Wi-Fiへの接続方法を教えてください",
    icon: Wifi,
  },
];
