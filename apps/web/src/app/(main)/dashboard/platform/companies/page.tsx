import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { onboardingMessages } from "@/lib/i18n/onboarding-copy";
import { currentCustomer, SESSION_COOKIE } from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { type CompanyRow, PlatformCompaniesWorkspace } from "./platform-companies-workspace";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${onboardingMessages[locale].platform.title} | Blueprint Authority` };
}

export default async function PlatformCompaniesPage() {
  const cookieStore = await cookies();
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = onboardingMessages[locale];
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");

  const customer = await currentCustomer(handle);
  if (customer.status === "unauthenticated") redirect("/auth/v2/login");
  if (customer.status === "unsupported") redirect("/unauthorized");

  const shell = (title: string, description: string) => (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
    </Card>
  );
  let body: React.ReactNode;
  if (customer.status !== "ready" || !customer.customer.companyTypes.includes("Platform")) {
    body = customer.status === "ready" ? shell(copy.platform.deniedTitle, copy.platform.deniedDescription) : shell(copy.platform.unavailableTitle, copy.platform.unavailableDescription);
  } else {
    const result = await onboardingSessionRequest(handle, "GET", "/api/v1/platform/companies");
    if (result.status === "unauthenticated") redirect("/auth/v2/login");
    if (result.status === "failed" && result.httpStatus === 403) body = shell(copy.platform.deniedTitle, copy.platform.deniedDescription);
    else if (result.status !== "ok") body = shell(copy.platform.unavailableTitle, copy.platform.unavailableDescription);
    else {
      const items = (result.data as { items?: CompanyRow[] } | null)?.items ?? [];
      body = <PlatformCompaniesWorkspace locale={locale} copy={copy} companies={items} />;
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">{copy.platform.title}</h1>
        <p className="max-w-3xl text-muted-foreground text-sm">{copy.platform.description}</p>
      </header>
      {body}
    </main>
  );
}
