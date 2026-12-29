import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { equipmentCopy } from "@/lib/company/equipment";
import { isServiceList, serviceCopy } from "@/lib/company/equipment-care";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { SESSION_COOKIE } from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { ServicesWorkspace } from "./services-workspace";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${serviceCopy[locale].title} | Blueprint Authority` };
}

/** When each machine needs its next service, the days planned for it and the work already done (spec 376). */
export default async function Page() {
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const result = await onboardingSessionRequest(handle, "GET", "/api/v1/company/equipment-services");
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  const list = result.status === "ok" && isServiceList(result.data) ? result.data : null;
  return (
    <PageFrame locale={locale}>
      {list ? (
        <ServicesWorkspace locale={locale} list={list} />
      ) : (
        <PageHeader
          locale={locale}
          title={serviceCopy[locale].title}
          description={result.httpStatus === 404 ? equipmentCopy[locale].notContractor : serviceCopy[locale].failed}
        />
      )}
    </PageFrame>
  );
}
