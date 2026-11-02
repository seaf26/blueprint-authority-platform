import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { SESSION_COOKIE, tenderTechnicalRecommendation, tenderTechnicalReview } from "@/server/auth/bff";

import { TechnicalRecommendationWorkspace } from "./technical-recommendation-workspace";

export default async function Page({ params }: { params: Promise<{ tenderId: string }> }) {
  const { tenderId } = await params;
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const [review, recommendation] = await Promise.all([
    tenderTechnicalReview(handle, tenderId),
    tenderTechnicalRecommendation(handle, tenderId),
  ]);
  if (review.status === "unauthenticated" || recommendation.status === "unauthenticated") redirect("/auth/v2/login");
  if (review.status !== "ready" && recommendation.status !== "ready") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>
            {locale === "ar" ? "مساحة توصيات اللجنة غير متاحة" : "Committee recommendation access required"}
          </CardTitle>
          <CardDescription>
            {locale === "ar"
              ? "تتطلب هذه المساحة عضوية لجنة المناقصة أو صلاحية اعتماد محددة لها."
              : "This workspace requires Tender committee membership or an approval authority scoped to this Tender."}
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }
  return (
    <TechnicalRecommendationWorkspace
      tenderId={tenderId}
      locale={locale}
      candidates={review.status === "ready" ? review.workspace : null}
      recommendationWorkspace={recommendation.status === "ready" ? recommendation.workspace : null}
    />
  );
}
