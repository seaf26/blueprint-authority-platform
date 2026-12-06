import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { onboardingMessages } from "@/lib/i18n/onboarding-copy";
import { SESSION_COOKIE } from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { type OpeningSessionData, OpeningSessionWorkspace } from "./opening-session-workspace";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${onboardingMessages[locale].tenderAward.session.title} | Blueprint Authority` };
}

export default async function OpeningSessionPage({ params }: { params: Promise<{ tenderId: string }> }) {
  const [{ tenderId }, cookieStore] = await Promise.all([params, cookies()]);
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = onboardingMessages[locale];
  const text = copy.tenderAward.session;
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");

  const result = await onboardingSessionRequest(handle, "GET", `/api/v1/tenders/${encodeURIComponent(tenderId)}/opening-session`);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  // Once the bids are opened, the printable award report (owner decision 2026-12-06) is one click away.
  const opened = result.status === "ok" && (result.data as OpeningSessionData | null)?.session != null;

  return (
    <PageFrame locale={locale}>
      <PageHeader
        locale={locale}
        title={text.title}
        description={text.description}
        actions={
          <div className="flex flex-wrap gap-2">
            {opened ? (
              <Button asChild>
                <Link href={`/dashboard/tenders/${encodeURIComponent(tenderId)}/award-report`}>
                  {dashboardMessages[locale].awardReport.openReport}
                </Link>
              </Button>
            ) : null}
            <Button asChild variant="outline">
              <Link href={`/dashboard/tenders/${encodeURIComponent(tenderId)}/opening`}>{text.back}</Link>
            </Button>
          </div>
        }
      />
      {result.status === "ok" ? (
        <OpeningSessionWorkspace locale={locale} copy={copy} tenderId={tenderId} data={result.data as OpeningSessionData} />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{result.status === "failed" && result.httpStatus < 500 ? text.denied : text.unavailable}</CardTitle>
            <CardDescription>{copy.common.unavailable}</CardDescription>
          </CardHeader>
        </Card>
      )}
    </PageFrame>
  );
}
