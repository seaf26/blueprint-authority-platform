import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { PeopleData } from "@/lib/company/people";
import { companyPeopleCopy } from "@/lib/i18n/company-people-copy";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { currentCustomer, SESSION_COOKIE } from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { PeopleWorkspace } from "./people-workspace";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${companyPeopleCopy[locale].title} | Blueprint Authority` };
}

/** Spec 368: who works in the company. The server decides what each person sees. */
export default async function CompanyPeoplePage() {
  const cookieStore = await cookies();
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = companyPeopleCopy[locale];
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");

  const customer = await currentCustomer(handle);
  if (customer.status === "unauthenticated") redirect("/auth/v2/login");
  if (customer.status === "unsupported") redirect("/unauthorized");

  let data: PeopleData | null = null;
  if (customer.status === "ready") {
    const result = await onboardingSessionRequest(handle, "GET", "/api/v1/company/people");
    if (result.status === "unauthenticated") redirect("/auth/v2/login");
    if (result.status === "ok") data = result.data as PeopleData;
  }

  return (
    <PageFrame locale={locale}>
      <PageHeader
        locale={locale}
        title={copy.title}
        description={data && !data.canManage ? copy.descriptionColleague : copy.description}
      />
      {data ? (
        <PeopleWorkspace locale={locale} initial={data} />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{copy.unavailableTitle}</CardTitle>
            <CardDescription>{copy.unavailable}</CardDescription>
          </CardHeader>
        </Card>
      )}
    </PageFrame>
  );
}
