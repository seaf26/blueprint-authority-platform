import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { StatusBadge } from "@/components/app/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type PeopleData, type PersonRecord, personJob, personName } from "@/lib/company/people";
import { companyAttendanceCopy } from "@/lib/i18n/company-attendance-copy";
import { companyPeopleCopy } from "@/lib/i18n/company-people-copy";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { currentCustomer, SESSION_COOKIE } from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";
import { isUuid } from "@/server/onboarding/route-helpers";

import { PersonWorkspace } from "./person-workspace";

/** The tab never names the person: tab titles stay in the browser's history. */
export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${companyPeopleCopy[locale].title} | Blueprint Authority` };
}

/** Spec 368: one person's record, for the HR Officer and the person only. */
export default async function PersonPage({ params }: { params: Promise<{ personId: string }> }) {
  const { personId } = await params;
  const cookieStore = await cookies();
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = companyPeopleCopy[locale];
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");

  const customer = await currentCustomer(handle);
  if (customer.status === "unauthenticated") redirect("/auth/v2/login");
  if (customer.status === "unsupported") redirect("/unauthorized");

  let record: PersonRecord | null = null;
  let company: PeopleData | null = null;
  let refused = !isUuid(personId);
  if (customer.status === "ready" && !refused) {
    const result = await onboardingSessionRequest(handle, "GET", `/api/v1/company/people/${personId}`);
    if (result.status === "unauthenticated") redirect("/auth/v2/login");
    if (result.status === "ok") record = result.data as PersonRecord;
    refused = result.status === "failed" && result.httpStatus === 404;
    // HR picks the project and the sign-in from lists.
    if (record?.canManage) {
      const list = await onboardingSessionRequest(handle, "GET", "/api/v1/company/people");
      if (list.status === "ok") company = list.data as PeopleData;
    }
  }
  const breadcrumb = [{ label: copy.back, href: "/dashboard/company/people" }, { label: copy.details }];

  if (!record) {
    return (
      <PageFrame locale={locale}>
        <PageHeader locale={locale} breadcrumb={breadcrumb} title={copy.title} />
        <Card>
          <CardHeader>
            <CardTitle>{copy.unavailableTitle}</CardTitle>
            <CardDescription>{refused ? copy.recordUnavailable : copy.unavailable}</CardDescription>
          </CardHeader>
        </Card>
      </PageFrame>
    );
  }

  return (
    <PageFrame locale={locale}>
      <PageHeader
        locale={locale}
        breadcrumb={breadcrumb}
        title={<bdi>{personName(record.person, locale)}</bdi>}
        description={<bdi>{personJob(record.person, locale)}</bdi>}
        actions={
          // Spec 371: the same two people may open both pages, HR and the person.
          <Link
            className={buttonVariants({ variant: "outline", className: "min-h-11 px-3 md:min-h-9" })}
            href={`/dashboard/company/attendance/${record.person.id}`}
            prefetch={false}
          >
            {companyAttendanceCopy[locale].title}
          </Link>
        }
        meta={record.person.hasLeft ? <StatusBadge status="pending">{copy.left}</StatusBadge> : undefined}
      />
      <PersonWorkspace
        accounts={company?.accounts ?? []}
        initial={record}
        locale={locale}
        projects={company?.projects ?? []}
      />
    </PageFrame>
  );
}
