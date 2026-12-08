import { clsx } from "clsx";
import { CircleCheck, CreditCard, Info, TriangleAlert } from "lucide-react";
import { PendingSubmitButton } from "@/features/auth/components/pending-submit-button";
import { openBillingPortal, startCheckout } from "../actions";
import {
  DAILY_QUESTION_LIMITS,
  PLAN_ERROR_MESSAGES,
  PLAN_LABELS,
  PLAN_NOTICE_MESSAGES,
  PLANS,
  type Plan,
  type PlanErrorCode,
  type PlanNoticeCode,
} from "../constants";
import { type QuestionUsage, remainingQuestions } from "../plan";

const PAYMENT_ISSUE_MESSAGE =
  "お支払いが確認できないため、無料プランになっています。「契約の管理」からお支払い方法を確認してください。";

const buttonClass =
  "flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-base font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-wait disabled:opacity-60";

type Props = {
  usage: QuestionUsage;
  /** 決済の設定があるか。無ければ申し込みのボタンを出さない */
  canCheckout: boolean;
  /** Stripe に続いている契約があるか（支払いの遅れで無料プランに見えている人も含む）。あれば申し込みではなく契約の管理を出す */
  hasSubscription: boolean;
  notice: PlanNoticeCode | null;
  error: PlanErrorCode | null;
};

/** プランの画面の本文：今のプラン・今日の回数・プランの比較・申し込み／管理のボタン */
export function PlanPanel({
  usage,
  canCheckout,
  hasSubscription,
  notice,
  error,
}: Props) {
  return (
    <div className="space-y-6">
      {error && <Message tone="danger">{PLAN_ERROR_MESSAGES[error]}</Message>}
      {notice && <Message tone="info">{PLAN_NOTICE_MESSAGES[notice]}</Message>}

      <section
        aria-labelledby="current-plan"
        className="rounded-2xl border border-line bg-surface p-4"
      >
        <h3 id="current-plan" className="text-sm text-muted">
          今のプラン
        </h3>
        <p className="mt-1 text-lg font-bold text-foreground">
          {PLAN_LABELS[usage.plan]}
        </p>
        <p className="mt-2 text-sm text-foreground">
          今日は {usage.used} / {usage.limit} 回 使いました（あと{" "}
          {remainingQuestions(usage)} 回）。回数は日本時間の 0 時に戻ります。
        </p>
      </section>

      <ul className="grid gap-3 sm:grid-cols-2">
        {PLANS.map((plan) => (
          <PlanCard key={plan} plan={plan} isCurrent={plan === usage.plan} />
        ))}
      </ul>

      {hasSubscription && usage.plan === "free" && (
        <Message tone="danger">{PAYMENT_ISSUE_MESSAGE}</Message>
      )}
      {hasSubscription ? (
        <form action={openBillingPortal}>
          <PendingSubmitButton
            className={clsx(
              buttonClass,
              "border border-line bg-surface text-foreground hover:border-brand hover:bg-brand-soft",
            )}
          >
            <CreditCard aria-hidden="true" className="size-5" />
            契約の管理（解約・お支払い方法）
          </PendingSubmitButton>
        </form>
      ) : canCheckout ? (
        <form action={startCheckout}>
          <PendingSubmitButton
            className={clsx(
              buttonClass,
              "bg-brand text-white hover:bg-brand-strong",
            )}
          >
            <CreditCard aria-hidden="true" className="size-5" />
            有料プランに申し込む
          </PendingSubmitButton>
          <p className="mt-2 text-xs text-muted">
            お支払いは Stripe
            の画面で行います（月額）。カードの情報はこのアプリには保存されません。
          </p>
        </form>
      ) : (
        <Message tone="info">{PLAN_ERROR_MESSAGES.not_configured}</Message>
      )}
    </div>
  );
}

function PlanCard({ plan, isCurrent }: { plan: Plan; isCurrent: boolean }) {
  return (
    <li
      className={clsx(
        "rounded-2xl border p-4",
        isCurrent ? "border-brand bg-brand-soft" : "border-line bg-surface",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="font-bold text-foreground">{PLAN_LABELS[plan]}</p>
        {isCurrent && (
          <span className="flex items-center gap-1 text-xs font-medium text-brand">
            <CircleCheck aria-hidden="true" className="size-4" />
            利用中
          </span>
        )}
      </div>
      <p className="mt-2 text-sm text-foreground">
        1 日 <span className="font-bold">{DAILY_QUESTION_LIMITS[plan]}</span>{" "}
        回まで質問できます
      </p>
      <p className="mt-1 text-xs text-muted">
        {plan === "free" ? "料金はかかりません" : "月額（Stripe でお支払い）"}
      </p>
    </li>
  );
}

function Message({
  tone,
  children,
}: {
  tone: "info" | "danger";
  children: string;
}) {
  const Icon = tone === "danger" ? TriangleAlert : Info;
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={clsx(
        "flex items-start gap-2 rounded-xl border px-4 py-3 text-sm leading-relaxed text-foreground",
        tone === "danger"
          ? "border-danger/40 bg-danger-soft"
          : "border-line bg-surface",
      )}
    >
      <Icon
        aria-hidden="true"
        className={clsx(
          "mt-0.5 size-4 shrink-0",
          tone === "danger" ? "text-danger" : "text-brand",
        )}
      />
      <p>{children}</p>
    </div>
  );
}
