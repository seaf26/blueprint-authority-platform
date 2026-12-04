import { cookies } from "next/headers";

import { PageLoadingSkeleton } from "@/components/dashboard-loading-state";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";

export default async function Loading() {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  const copy = dashboardMessages[locale].technical;

  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto w-full max-w-5xl" aria-busy="true">
      <Card>
        <CardHeader>
          <CardTitle>{copy.reviewLoadingTitle}</CardTitle>
          <CardDescription>{copy.reviewLoadingDescription}</CardDescription>
        </CardHeader>
      </Card>
      <PageLoadingSkeleton className="mt-6" />
    </div>
  );
}
