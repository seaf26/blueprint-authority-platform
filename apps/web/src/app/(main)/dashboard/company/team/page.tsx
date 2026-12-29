import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { yourTeamCopy } from "@/lib/i18n/your-team-copy";
import { currentCustomer, SESSION_COOKIE } from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { type CompanyTeams, YourTeamWorkspace } from "./your-team-workspace";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${yourTeamCopy[locale].title} | Blueprint Authority` };
}

/** Spec 369: each company sets its team size and who does each job. */
export default async function YourTeamPage() {
  const cookieStore = await cookies();
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = yourTeamCopy[locale];
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");

  const customer = await currentCustomer(handle);
  if (customer.status === "unauthenticated") redirect("/auth/v2/login");
  if (customer.status === "unsupported") redirect("/unauthorized");

  let teams: CompanyTeams | null = null;
  if (customer.status === "ready") {
    const result = await onboardingSessionRequest(handle, "GET", "/api/v1/company/team");
    if (result.status === "unauthenticated") redirect("/auth/v2/login");
    if (result.status === "ok") teams = result.data as CompanyTeams;
  }

  return (
    <PageFrame locale={locale}>
      <PageHeader locale={locale} title={copy.title} description={copy.description} />
      {teams && teams.teams.length > 0 ? (
        <YourTeamWorkspace copy={copy} initial={teams} />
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
