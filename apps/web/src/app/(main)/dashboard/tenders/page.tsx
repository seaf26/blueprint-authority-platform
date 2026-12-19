import type { ReactNode } from "react";

import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, interpolate, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import {
  myTenderRegistrations,
  permittedProjectDetails,
  SESSION_COOKIE,
  tenderPrequalification,
  tenderStatus,
} from "@/server/auth/bff";
import { myTendersStatusCopy } from "@/lib/i18n/my-tenders-status-copy";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";

export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = dashboardMessages[locale].opportunities;
  return {
    title: `${dashboardMessages[locale].nav.myTenders} | Blueprint Authority`,
    description: copy.myRegistrationsIntro,
  };
}

export default async function Page() {
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = dashboardMessages[locale].opportunities;
  if (!handle) redirect("/auth/v2/login");
  const result = await myTenderRegistrations(handle);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  const registrationPresentation =
    result.status === "ready"
      ? await Promise.all(
          result.registrations.map(async (registration) => {
            const [projectResult, boqResult, statusResult, prequalResult] = await Promise.all([
              permittedProjectDetails(handle, registration.projectId),
              onboardingSessionRequest(
                handle,
                "GET",
                `/api/v1/tenders/${encodeURIComponent(registration.tenderId)}/boq-title`,
              ),
              tenderStatus(handle, registration.tenderId),
              tenderPrequalification(handle, registration.tenderId),
            ]);
            const status =
              statusResult.status === "ready" && statusResult.workspace.audience === "contractor"
                ? statusResult.workspace
                : null;
            const attempts = prequalResult.status === "ready" ? prequalResult.workspace.attempts : [];
            const latestAttempt = attempts.length ? attempts[attempts.length - 1] : null;
            const boqData = boqResult.status === "ok" ? (boqResult.data as { boqTitle?: unknown } | null) : null;
            const projectLocale =
              projectResult.status === "ready"
                ? resolveDashboardLocale(projectResult.project.settings.uiLocale ?? locale)
                : locale;
            return {
              ...registration,
              locale: projectLocale,
              timeZone: projectResult.status === "ready" ? projectResult.project.settings.timezone : "UTC",
              projectLabel: projectResult.status === "ready" ? projectResult.project.label : null,
              boqTitle:
                typeof boqData?.boqTitle === "string" && boqData.boqTitle.trim() !== "" ? boqData.boqTitle : null,
              copy: dashboardMessages[projectLocale].opportunities,
              status,
              // Qualification as the bidder sees it: not sent, under review, passed, not passed, or needs updating.
              qualification: !status
                ? null
                : status.qualification === "Pass"
                  ? ("passed" as const)
                  : status.qualification === "Fail"
                    ? ("failed" as const)
                    : status.qualification === "not-current"
                      ? ("notCurrent" as const)
                      : latestAttempt && latestAttempt.decision === null
                        ? ("underReview" as const)
                        : ("notSent" as const),
            };
          }),
        )
      : [];

  let tenderContent: ReactNode;
  if (result.status === "ready" && result.registrations.length === 0) {
    tenderContent = (
      <Card>
        <CardHeader>
          <CardTitle>{copy.noRegistrationsTitle}</CardTitle>
          <CardDescription>{copy.noRegistrationsDescription}</CardDescription>
        </CardHeader>
      </Card>
    );
  } else if (result.status === "ready") {
    tenderContent = (
      <div className="grid gap-4">
        {registrationPresentation.map((registration) => (
          <Card
            key={registration.tenderId}
            lang={registration.locale}
            dir={registration.locale === "ar" ? "rtl" : "ltr"}
          >
            <CardHeader>
              <CardTitle>{registration.projectLabel ?? registration.packageNumber}</CardTitle>
              <CardDescription>
                {registration.boqTitle ? (
                  <span className="block font-medium text-foreground">{registration.boqTitle}</span>
                ) : null}
                {registration.projectLabel ? <span className="block">{registration.packageNumber}</span> : null}
                {interpolate(registration.copy.initialDue, {
                  date: registration.initialDeadline
                    ? formatProjectDateTime(registration.initialDeadline, registration.locale, registration.timeZone ?? "UTC")
                    : "—",
                })}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {(() => {
                const st = myTendersStatusCopy[registration.locale];
                const status = registration.status;
                const tenderPath = `/dashboard/tenders/${encodeURIComponent(registration.tenderId)}`;
                const bidTeamOnly = registration.bidTeamOnly === true;
                if (!status) {
                  return (
                    <div className="flex flex-wrap justify-end gap-2">
                      {bidTeamOnly ? null : (
                        <Button asChild variant="outline">
                          <Link href={`${tenderPath}/prequalification`}>{registration.copy.openRequirements}</Link>
                        </Button>
                      )}
                      <Button asChild>
                        <Link href={`${tenderPath}/documents`}>{registration.copy.issuedDocuments}</Link>
                      </Button>
                    </div>
                  );
                }
                const qualification = registration.qualification ?? "notSent";
                const passed = qualification === "passed";
                const bidText =
                  status.bidStatus === "submitted"
                    ? st.bidSent
                    : status.bidStatus === "no-bid"
                      ? st.noBid
                      : passed
                        ? interpolate(st.bidNotSent, {
                            date: formatProjectDateTime(
                              status.bidDeadline,
                              registration.locale,
                              registration.timeZone ?? "UTC",
                            ),
                          })
                        : st.bidLocked;
                const steps = [
                  { label: st.registered, value: "✓", done: true },
                  { label: st.qualification, value: st[qualification], done: passed },
                  { label: st.bid, value: bidText, done: status.bidStatus === "submitted" },
                ];
                const next =
                  status.stage !== "published" || (bidTeamOnly && !passed)
                    ? null
                    : qualification === "notSent"
                      ? { href: `${tenderPath}/prequalification`, label: st.nextPrequal }
                      : qualification === "notCurrent" || qualification === "failed"
                        ? { href: `${tenderPath}/prequalification`, label: st.nextFix }
                        : passed && status.bidStatus === "not-submitted"
                          ? { href: `${tenderPath}/documents`, label: st.nextBid }
                          : null;
                return (
                  <>
                    <ol className="grid gap-2 sm:grid-cols-3">
                      {steps.map((step) => (
                        <li
                          key={step.label}
                          className={`rounded-lg border px-3 py-2 ${step.done ? "border-primary/40 bg-primary/5" : ""}`}
                        >
                          <p className="text-muted-foreground text-xs">{step.label}</p>
                          <p className="text-sm font-medium">{step.value}</p>
                        </li>
                      ))}
                    </ol>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <Link
                        className="text-muted-foreground text-sm underline-offset-2 hover:underline"
                        href={`${tenderPath}/status`}
                      >
                        {status.stage === "closed" ? st.closed : st.details}
                      </Link>
                      <div className="flex flex-wrap gap-2">
                        <Button asChild variant="outline">
                          <Link href={`${tenderPath}/documents`}>{registration.copy.issuedDocuments}</Link>
                        </Button>
                        {next ? (
                          <Button asChild>
                            <Link href={next.href}>{next.label}</Link>
                          </Button>
                        ) : bidTeamOnly ? null : (
                          <Button asChild variant="outline">
                            <Link href={`${tenderPath}/prequalification`}>{registration.copy.openRequirements}</Link>
                          </Button>
                        )}
                      </div>
                    </div>
                  </>
                );
              })()}
            </CardContent>
          </Card>
        ))}
      </div>
    );
  } else {
    tenderContent = (
      <Card>
        <CardHeader>
          <CardTitle>{result.status === "denied" ? copy.contractorRequiredTitle : copy.loadErrorTitle}</CardTitle>
          <CardDescription>
            {result.status === "denied" ? copy.contractorRequiredDescription : copy.loadErrorDescription}
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <PageFrame locale={locale}>
      <PageHeader
        locale={locale}
        title={dashboardMessages[locale].nav.myTenders}
        description={copy.myRegistrationsIntro}
        actions={
          <Button asChild>
            <Link href="/dashboard/tenders/browse">{copy.title}</Link>
          </Button>
        }
      />

      {tenderContent}
    </PageFrame>
  );
}
