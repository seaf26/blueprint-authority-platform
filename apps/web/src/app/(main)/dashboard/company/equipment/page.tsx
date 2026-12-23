import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { equipmentCopy, isEquipmentList } from "@/lib/company/equipment";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { SESSION_COOKIE } from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { EquipmentWorkspace } from "./equipment-workspace";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${equipmentCopy[locale].title} | Blueprint Authority` };
}

/** A contractor's own machines, where each one is, and its papers with expiry warnings (spec 367). */
export default async function Page() {
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = equipmentCopy[locale];
  const result = await onboardingSessionRequest(handle, "GET", "/api/v1/company/equipment");
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  const list = result.status === "ok" && isEquipmentList(result.data) ? result.data : null;
  return (
    <PageFrame locale={locale}>
      {list ? (
        <EquipmentWorkspace locale={locale} initial={list} />
      ) : (
        <PageHeader
          locale={locale}
          title={copy.title}
          description={result.httpStatus === 404 ? copy.notContractor : copy.failed}
        />
      )}
    </PageFrame>
  );
}
