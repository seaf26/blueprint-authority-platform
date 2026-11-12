import { cookies } from "next/headers";

import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";

export async function DashboardLoadingState() {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  const copy = dashboardMessages[locale].nav;

  return (
    <div
      lang={locale}
      dir={locale === "ar" ? "rtl" : "ltr"}
      className="mx-auto w-full max-w-5xl"
      role="status"
      aria-busy="true"
    >
      <Card>
        <CardHeader>
          <CardTitle>{copy.loadingWorkspaceTitle}</CardTitle>
          <CardDescription>{copy.loadingWorkspaceDescription}</CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}
