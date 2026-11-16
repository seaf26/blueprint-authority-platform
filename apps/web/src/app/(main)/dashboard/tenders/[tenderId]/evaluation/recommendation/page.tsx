import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { SESSION_COOKIE } from "@/server/auth/bff";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  const copy = dashboardMessages[locale].technical;
  return { title: copy.recommendationPageTitle, description: copy.recommendationPageDescription };
}

export default async function Page() {
  const cookieStore = await cookies();
  if (!cookieStore.get(SESSION_COOKIE)?.value) redirect("/auth/v2/login");
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = dashboardMessages[locale].technical;

  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto w-full max-w-5xl">
      <Card>
        <CardHeader>
          <CardTitle>{copy.recommendationUnavailableTitle}</CardTitle>
          <CardDescription>{copy.recommendationDeferred}</CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}
