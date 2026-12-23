import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { AttendanceMonth } from "@/lib/company/attendance";
import { dayInEgypt } from "@/lib/company/attendance-marks.mjs";
import { personJob, personName } from "@/lib/company/people";
import { companyAttendanceCopy } from "@/lib/i18n/company-attendance-copy";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { currentCustomer, SESSION_COOKIE } from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";
import { isUuid } from "@/server/onboarding/route-helpers";

import { MonthWorkspace } from "./month-workspace";

type Props = { params: Promise<{ personId: string }>; searchParams: Promise<{ month?: string | string[] }> };

/** The tab never names the person: tab titles stay in the browser's history. */
export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${companyAttendanceCopy[locale].title} | Blueprint Authority` };
}

/** Spec 371: one person's month, for the HR Officer and the person only. */
export default async function PersonAttendancePage({ params, searchParams }: Props) {
  const [{ personId }, search] = await Promise.all([params, searchParams]);
  const cookieStore = await cookies();
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = companyAttendanceCopy[locale];
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");

  const customer = await currentCustomer(handle);
  if (customer.status === "unauthenticated") redirect("/auth/v2/login");
  if (customer.status === "unsupported") redirect("/unauthorized");

  const thisMonth = dayInEgypt(new Date()).slice(0, 7);
  const month =
    typeof search.month === "string" && /^20\d{2}-(0[1-9]|1[0-2])$/.test(search.month) && search.month <= thisMonth
      ? search.month
      : thisMonth;
  let data: AttendanceMonth | null = null;
  let refused = !isUuid(personId);
  if (customer.status === "ready" && !refused) {
    const result = await onboardingSessionRequest(
      handle,
      "GET",
      `/api/v1/company/attendance/people/${personId}/months/${month}`,
    );
    if (result.status === "unauthenticated") redirect("/auth/v2/login");
    if (result.status === "ok") data = result.data as AttendanceMonth;
    refused = result.status === "failed" && result.httpStatus === 404;
  }
  const breadcrumb = [{ label: copy.title, href: "/dashboard/company/attendance" }, { label: copy.myMonth }];

  return (
    <PageFrame locale={locale}>
      <PageHeader
        locale={locale}
        breadcrumb={breadcrumb}
        title={data && !data.isMe ? <bdi>{personName(data.person, locale)}</bdi> : copy.myMonth}
        description={data && !data.isMe ? <bdi>{personJob(data.person, locale)}</bdi> : undefined}
      />
      {data ? (
        <MonthWorkspace key={`${personId}/${month}`} initial={data} locale={locale} />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{copy.unavailableTitle}</CardTitle>
            <CardDescription>{refused ? copy.notForYou : copy.unavailable}</CardDescription>
          </CardHeader>
        </Card>
      )}
    </PageFrame>
  );
}
