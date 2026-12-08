import Link from "next/link";
import { PLAN_LABELS, PLAN_PATH } from "../constants";
import { type QuestionUsage, remainingQuestions } from "../plan";

/**
 * 入力欄の下に出す「今日あと○回」とプランの画面へのリンク。
 * 数はページを開いたときの値に、その後に送った回数を足したもの（正しい数はサーバーが数えている）
 */
export function QuotaStatus({ usage }: { usage: QuestionUsage }) {
  const remaining = remainingQuestions(usage);
  return (
    <div className="flex items-center justify-between gap-2 text-xs text-muted">
      {/* 375px 幅でも 1 行に収まるよう短くする（プランの名前はリンクの文言で分かる） */}
      <p role="status">
        今日あと
        <span className="mx-0.5 font-bold text-foreground">{remaining}</span>回
        <span className="sr-only">（{PLAN_LABELS[usage.plan]}）</span>
        <span aria-hidden="true"> / </span>1 日 {usage.limit} 回
      </p>
      <Link
        href={PLAN_PATH}
        className="inline-flex min-h-11 shrink-0 items-center rounded-lg px-2 font-medium text-brand underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        {usage.plan === "free" ? "有料プランへ" : "プランの管理"}
      </Link>
    </div>
  );
}
