import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { SESSION_COOKIE, tenderCommitteeClarificationHistory, tenderTechnicalReview } from "@/server/auth/bff";

import { TenderTechnicalReviewWorkspace } from "./technical-review-workspace";

export default async function Page({ params }: { params: Promise<{ tenderId: string }> }) {
  const { tenderId } = await params;
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const [review, history] = await Promise.all([
    tenderTechnicalReview(handle, tenderId),
    tenderCommitteeClarificationHistory(handle, tenderId),
  ]);
  if (review.status === "unauthenticated" || history.status === "unauthenticated") redirect("/auth/v2/login");
  if (review.status !== "ready") {
    let title: string;
    if (locale === "ar") {
      title = review.status === "denied" ? "تتطلب الشاشة صلاحية اللجنة الفنية" : "المراجعة الفنية غير متاحة";
    } else {
      title = review.status === "denied" ? "Committee access required" : "Technical review unavailable";
    }
    return (
      <Card>
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>
            {locale === "ar"
              ? "لا تتوفر مساحة مراجعة العروض الفنية لهذا الحساب أو لهذه المناقصة."
              : "The technical bid workspace is unavailable for this account or Tender."}
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }
  return (
    <TenderTechnicalReviewWorkspace
      workspace={review.workspace}
      history={history.status === "ready" ? history.requests : []}
      locale={locale}
    />
  );
}
