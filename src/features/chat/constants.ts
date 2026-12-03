import {
  CalendarDays,
  KeyRound,
  type LucideIcon,
  ReceiptText,
  Wifi,
} from "lucide-react";

/** Lv.1 ではボットは固定の見本を返す。Lv.2 で AI の応答に置き換える。 */
export const BOT_SAMPLE_REPLY = "Lv.2 で AI につなぎます。いまは見本の返事です";

export const BOT_REPLY_DELAY_MS = 500;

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
