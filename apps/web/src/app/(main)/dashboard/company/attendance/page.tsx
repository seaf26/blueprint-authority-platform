import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { AttendanceDay, AttendanceOverview } from "@/lib/company/attendance";
import { companyAttendanceCopy } from "@/lib/i18n/company-attendance-copy";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { currentCustomer, SESSION_COOKIE } from "@/server/auth/bff";
import { attendanceDayPath, isDay } from "@/server/company-attendance";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { AttendanceWorkspace } from "./attendance-workspace";

type Search = { place?: string | string[]; day?: string | string[] };

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${companyAttendanceCopy[locale].title} | Blueprint Authority` };
}

/** Spec 371: the person's own day first, then the roll call of a place they mark. */
export default async function CompanyAttendancePage({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const cookieStore = await cookies();
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = companyAttendanceCopy[locale];
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");

  const customer = await currentCustomer(handle);
  if (customer.status === "unauthenticated") redirect("/auth/v2/login");
  if (customer.status === "unsupported") redirect("/unauthorized");

  let overview: AttendanceOverview | null = null;
  let day: AttendanceDay | null = null;
  let refused = false;
  let failed = customer.status !== "ready";
  if (customer.status === "ready") {
    const result = await onboardingSessionRequest(handle, "GET", "/api/v1/company/attendance");
    if (result.status === "unauthenticated") redirect("/auth/v2/login");
    if (result.status === "ok") overview = result.data as AttendanceOverview;
    refused = result.status === "failed" && result.httpStatus === 404;
    failed = overview === null;
  }
  if (overview && overview.places.length > 0) {
    // An address naming another place, or a day still to come, opens the first place today.
    const place = overview.places.find(({ id }) => id === search.place) ?? overview.places[0];
    const wanted = isDay(search.day) && search.day <= overview.today ? search.day : overview.today;
    const path = attendanceDayPath(place.id, wanted);
    const result = path ? await onboardingSessionRequest(handle, "GET", path) : null;
    if (result?.status === "unauthenticated") redirect("/auth/v2/login");
    if (result?.status === "ok") day = result.data as AttendanceDay;
    failed = day === null;
  }

  return (
    <PageFrame locale={locale}>
      <PageHeader
        locale={locale}
        title={copy.title}
        description={overview && overview.places.length === 0 ? copy.descriptionMine : copy.description}
      />
      {overview ? <AttendanceWorkspace day={day} locale={locale} overview={overview} /> : null}
      {failed ? (
        <Card>
          <CardHeader>
            <CardTitle>{copy.unavailableTitle}</CardTitle>
            <CardDescription>{refused ? copy.notForYou : copy.unavailable}</CardDescription>
          </CardHeader>
        </Card>
      ) : null}
    </PageFrame>
  );
}
