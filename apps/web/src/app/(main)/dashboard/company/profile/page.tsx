import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { companyProfileCopy } from "@/lib/i18n/company-profile-copy";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { currentCustomer, SESSION_COOKIE } from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { type CompanyProfile, CompanyProfileWorkspace } from "./company-profile-workspace";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${companyProfileCopy[locale].title} | Blueprint Authority` };
}

export default async function CompanyProfilePage() {
  const cookieStore = await cookies();
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = companyProfileCopy[locale];
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");

  const customer = await currentCustomer(handle);
  if (customer.status === "unauthenticated") redirect("/auth/v2/login");
  if (customer.status === "unsupported") redirect("/unauthorized");

  let profile: CompanyProfile | null = null;
  if (customer.status === "ready") {
    const result = await onboardingSessionRequest(handle, "GET", "/api/v1/company/profile");
    if (result.status === "unauthenticated") redirect("/auth/v2/login");
    if (result.status === "ok") profile = result.data as CompanyProfile;
  }

  return (
    <PageFrame locale={locale}>
      <PageHeader locale={locale} title={copy.title} description={copy.description} />
      {profile ? (
        <CompanyProfileWorkspace locale={locale} copy={copy} initial={profile} />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{copy.unavailableTitle}</CardTitle>
            <CardDescription>{copy.unavailableDescription}</CardDescription>
          </CardHeader>
        </Card>
      )}
    </PageFrame>
  );
}
