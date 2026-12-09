import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LOGIN_PATH } from "@/features/auth/constants";
import { getCurrentUser } from "@/features/auth/session";
import {
  getQuestionUsage,
  getSubscriptionStatus,
} from "@/features/billing/billing-store";
import { PlanPanel } from "@/features/billing/components/plan-panel";
import {
  isPlanErrorCode,
  isPlanNoticeCode,
} from "@/features/billing/constants";
import {
  hasLiveSubscription,
  type QuestionUsage,
} from "@/features/billing/plan";
import { AppShell, LoadingNotice } from "@/features/chat/components/app-shell";
import { StorageErrorNotice } from "@/features/chat/components/storage-error-notice";
import { reportError } from "@/lib/report-error";
import { isStripeConfigured } from "@/lib/stripe";

export const metadata: Metadata = {
  title: "プラン | 社内ヘルプチャット | サンプル商事",
};

async function Plan({
  searchParams,
}: {
  searchParams: PageProps<"/plan">["searchParams"];
}) {
  const user = await getCurrentUser();
  if (!user) redirect(LOGIN_PATH);
  const { checkout, error } = await searchParams;

  let usage: QuestionUsage;
  let status: string | null;
  try {
    [usage, status] = await Promise.all([
      getQuestionUsage(user.id),
      getSubscriptionStatus(user.id),
    ]);
  } catch (loadError) {
    reportError("plan", loadError);
    return <StorageErrorNotice />;
  }
  return (
    <PlanPanel
      usage={usage}
      canCheckout={isStripeConfigured()}
      hasSubscription={hasLiveSubscription(status)}
      notice={isPlanNoticeCode(checkout) ? checkout : null}
      error={isPlanErrorCode(error) ? error : null}
    />
  );
}

/** プランの画面：今のプランと今日の回数、有料プランの申し込み・契約の管理 */
export default function PlanPage({ searchParams }: PageProps<"/plan">) {
  return (
    <AppShell>
      <div className="flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto w-full max-w-3xl px-4 py-6">
          <h2 className="mb-4 text-base font-bold text-foreground">プラン</h2>
          <Suspense fallback={<LoadingNotice />}>
            <Plan searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
    </AppShell>
  );
}
