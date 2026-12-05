import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";

import type { Metadata } from "next";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, interpolate, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import { onboardingMessages } from "@/lib/i18n/onboarding-copy";
import { mySealedTenderBid, permittedProjectDetails, projectNotifications, SESSION_COOKIE, tenderStatus } from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { ProjectNotificationsPanel } from "../../../projects/[projectId]/project-notifications-panel";
import type { LetterData } from "../letter-of-award/letter-of-award-response";
import type { OpeningSessionData } from "../opening-session/opening-session-workspace";
import { DeadlineExtensionForm } from "./deadline-extension-form";
import { OwnerTenderHub } from "./owner-tender-hub";

type Locale = "en" | "ar";
const TENDER_NOTICE_CODES = ["tender-bid-deadline-extended", "tender-prequalification-decision-recorded", "tender-alternative-decision-recorded"] as const;

function formatNumber(value: number, locale: Locale) {
  return new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(value);
}

export async function generateMetadata({ params }: { params: Promise<{ tenderId: string }> }): Promise<Metadata> {
  const [{ tenderId }, cookieStore] = await Promise.all([params, cookies()]);
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (handle) {
    const result = await tenderStatus(handle, tenderId);
    if (result.status === "ready") {
      const project = await permittedProjectDetails(handle, result.workspace.projectId);
      if (project.status === "ready") locale = resolveDashboardLocale(project.project.settings.uiLocale ?? locale);
    }
  }
  return { title: dashboardMessages[locale].tenderStatus.metadataTitle };
}

export default async function Page({ params }: { params: Promise<{ tenderId: string }> }) {
  const cookieStore = await cookies();
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value) as Locale;
  const { tenderId } = await params;
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const result = await tenderStatus(handle, tenderId);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");

  // Owner side: the Procurement Manager reads the status record; the Owner CEO and the committee read the
  // opening-session and award records instead. Each part of the page shows only what the viewer may read.
  const ownerSide = result.status === "denied" || (result.status === "ready" && result.workspace.audience === "owner");
  const [openingRead, letterRead] = ownerSide
    ? await Promise.all([
        onboardingSessionRequest(handle, "GET", `/api/v1/tenders/${encodeURIComponent(tenderId)}/opening-session`),
        onboardingSessionRequest(handle, "GET", `/api/v1/tenders/${encodeURIComponent(tenderId)}/letter-of-award`),
      ])
    : [null, null];
  if (openingRead?.status === "unauthenticated" || letterRead?.status === "unauthenticated") redirect("/auth/v2/login");
  const opening = openingRead?.status === "ok" ? (openingRead.data as OpeningSessionData) : null;
  const letter = letterRead?.status === "ok" ? (letterRead.data as LetterData) : null;

  if (result.status !== "ready" && opening !== null) {
    const openingProject = await permittedProjectDetails(handle, opening.project_id);
    const hubLocale = openingProject.status === "ready" ? resolveDashboardLocale(openingProject.project.settings.uiLocale ?? locale) : locale;
    return (
      <div lang={hubLocale} dir={hubLocale === "ar" ? "rtl" : "ltr"} className="mx-auto flex w-full max-w-6xl flex-col gap-6">
        <OwnerTenderHub
          locale={hubLocale}
          timeZone={openingProject.status === "ready" ? openingProject.project.settings.timezone ?? "UTC" : "UTC"}
          tenderId={tenderId}
          projectId={opening.project_id}
          projectLabel={openingProject.status === "ready" ? openingProject.project.label : null}
          status={null}
          opening={opening}
          letter={letter}
          now={Date.now()}
        />
      </div>
    );
  }

  if (result.status !== "ready") {
    const copy = dashboardMessages[locale].tenderStatus;
    const title = result.status === "denied" ? copy.deniedTitle : result.status === "inaccessible" ? copy.notFound : copy.unavailableTitle;
    const description = result.status === "denied" ? copy.deniedDescription : result.status === "unavailable" ? copy.unavailableDescription : "";
    return (
      <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto w-full max-w-5xl space-y-5">
        <Card><CardHeader><CardTitle>{title}</CardTitle>{description ? <CardDescription>{description}</CardDescription> : null}</CardHeader></Card>
        <Button asChild variant="outline"><Link href="/dashboard/tenders">{copy.backContractor}</Link></Button>
      </div>
    );
  }

  const workspace = result.workspace;
  const project = await permittedProjectDetails(handle, workspace.projectId);
  if (project.status === "ready") locale = resolveDashboardLocale(project.project.settings.uiLocale ?? locale);
  const timeZone = project.status === "ready" ? project.project.settings.timezone ?? "UTC" : "UTC";
  const copy = dashboardMessages[locale].tenderStatus;
  const isOwner = workspace.audience === "owner";
  const [ownBid, notifications] = isOwner
    ? [null, null]
    : await Promise.all([mySealedTenderBid(handle, tenderId), projectNotifications(handle, workspace.projectId)]);
  if (ownBid?.status === "unauthenticated") redirect("/auth/v2/login");
  if (notifications?.status === "unauthenticated") redirect("/auth/v2/login");
  const backHref = isOwner ? "/dashboard/tenders/openings" : "/dashboard/tenders";
  const backLabel = isOwner ? copy.backOwner : copy.backContractor;
  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className={isOwner ? "mx-auto flex w-full max-w-6xl flex-col gap-6" : "mx-auto flex w-full max-w-5xl flex-col gap-6"}>
      {workspace.audience === "owner" ? (
        <OwnerTenderHub
          locale={locale}
          timeZone={timeZone}
          tenderId={tenderId}
          projectId={workspace.projectId}
          projectLabel={project.status === "ready" ? project.project.label : null}
          status={workspace}
          opening={opening}
          letter={letter}
          now={Date.now()}
        />
      ) : (
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-balance font-semibold text-2xl tracking-tight">{copy.title}</h1>
          <p className="text-muted-foreground max-w-3xl text-sm leading-6">{copy.description}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {workspace.audience === "contractor" &&
          workspace.stage === "published" &&
          workspace.registration === "registered" &&
          workspace.qualification === "Pass" ? (
            <Button asChild>
              <Link href={`/dashboard/tenders/${encodeURIComponent(tenderId)}/documents`}>{copy.openBidWorkspace}</Link>
            </Button>
          ) : null}
          {workspace.audience === "contractor" && workspace.registration === "registered" ? (
            <Button asChild variant="outline">
              <Link href={`/dashboard/tenders/${encodeURIComponent(tenderId)}/letter-of-award`}>{onboardingMessages[locale].tenderAward.letter.link}</Link>
            </Button>
          ) : null}
          <Button asChild variant="outline"><Link href={backHref}>{backLabel}</Link></Button>
        </div>
      </header>
      )}
      {workspace.audience === "owner" ? (
        <>
          <Card>
            <CardHeader><CardTitle>{copy.owner}</CardTitle><CardDescription><span>{copy.stage}: </span>{copy.stageValues[workspace.stage]}</CardDescription></CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {([
                ["registered", workspace.counts.registered], ["qualified", workspace.counts.qualified],
                ["disqualified", workspace.counts.disqualified], ["bidSubmitted", workspace.counts.bidSubmitted],
                ["noBidQualified", workspace.counts.noBidQualified],
              ] as const).map(([key, count]) => (
                <div key={key} className="rounded-lg border p-4"><p className="text-muted-foreground text-sm">{copy[key]}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{formatNumber(count, locale)}</p></div>
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>{copy.deadlines}</CardTitle></CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-3">
              {([
                ["prequalificationDeadline", workspace.deadlines.prequalification], ["bidDeadline", workspace.deadlines.bid], ["openingDeadline", workspace.deadlines.opening],
              ] as const).map(([key, value]) => <div key={key}><p className="text-muted-foreground text-sm">{copy[key]}</p><p className="font-medium">{formatProjectDateTime(value, locale, timeZone)}</p></div>)}
            </CardContent>
          </Card>
          {workspace.stage === "published" ? (
            <DeadlineExtensionForm
              tenderId={tenderId}
              locale={locale}
              currentDeadline={workspace.deadlines.bid}
              timeZone={timeZone}
              packageBusinessVersion={workspace.packageBusinessVersion}
              bidDeadlineVersion={workspace.bidDeadlineVersion}
            />
          ) : null}
          <Card>
            <CardHeader><CardTitle>{copy.pending}</CardTitle><CardDescription>{formatNumber(workspace.pendingItems.length, locale)}</CardDescription></CardHeader>
            <CardContent className="space-y-3">
              {workspace.pendingItems.length ? workspace.pendingItems.map((item) => (
                <div key={`${item.kind}-${item.recordId}`} className="flex flex-wrap items-start justify-between gap-3 rounded-lg border p-4">
                  <div><p className="font-medium">{copy[item.kind]}</p><p className="text-muted-foreground mt-1 text-sm">{copy.accountable}: <bdi dir="auto">{copy.accountablePartyValues[item.accountableParty]}</bdi></p></div>
                  <div className="text-end text-sm"><p>{interpolate(copy.age, { minutes: formatNumber(item.ageMinutes, locale) })}</p><bdi className="text-muted-foreground text-xs" dir="ltr">{item.recordId}</bdi></div>
                </div>
              )) : <p className="text-muted-foreground text-sm">{copy.noPendingItems}</p>}
            </CardContent>
          </Card>
        </>
      ) : (
        <>
          <ProjectNotificationsPanel
            projectId={workspace.projectId}
            locale={locale}
            timeZone={timeZone}
            status={notifications?.status === "ready" ? "ready" : notifications?.status === "inaccessible" ? "inaccessible" : "unavailable"}
            initialItems={notifications?.status === "ready" ? notifications.items.filter((item) => TENDER_NOTICE_CODES.includes(item.code as (typeof TENDER_NOTICE_CODES)[number])) : []}
            allowedCodes={TENDER_NOTICE_CODES}
            copy={dashboardMessages[locale].workspace.design.transmittalReviewPage}
          />
          <Card>
            <CardHeader><CardTitle>{copy.contractor}</CardTitle></CardHeader>
            <CardContent className="grid gap-5 sm:grid-cols-2">
              <div><p className="text-muted-foreground text-sm">{copy.registration}</p><p className="font-medium">{workspace.registration === "registered" ? copy.registeredValue : copy.noRegistration}</p></div>
              <div><p className="text-muted-foreground text-sm">{copy.currentPackageVersion}</p><p className="font-medium tabular-nums">{formatNumber(workspace.packageBusinessVersion, locale)}</p></div>
              <div><p className="text-muted-foreground text-sm">{copy.qualification}</p><p className="font-medium">{({ none: copy.none, Pass: copy.pass, Fail: copy.fail, "not-current": copy.notCurrent })[workspace.qualification]}</p></div>
              <div><p className="text-muted-foreground text-sm">{copy.bidDeadline}</p><p className="font-medium tabular-nums">{formatProjectDateTime(workspace.bidDeadline, locale, timeZone)}</p></div>
              <div><p className="text-muted-foreground text-sm">{copy.bidStatus}</p><p className="font-medium">{workspace.bidStatus === "submitted" ? copy.submitted : workspace.bidStatus === "no-bid" ? copy.noBid : copy.notSubmitted}</p></div>
              {workspace.bidStatus === "submitted" && ownBid?.status === "ready" && ownBid.bid.receipt ? (
                <div><p className="text-muted-foreground text-sm">{copy.receiptTime}</p><p className="font-medium tabular-nums">{formatProjectDateTime(ownBid.bid.receipt.serverReceivedAt, locale, timeZone)}</p></div>
              ) : null}
              <div><p className="text-muted-foreground text-sm">{copy.acknowledgements}</p><p className="font-medium tabular-nums">{workspace.acknowledgedAddendumNumbers.length ? workspace.acknowledgedAddendumNumbers.map((number) => formatNumber(number, locale)).join(", ") : copy.noAcknowledgements}</p></div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>{copy.clarifications}</CardTitle><CardDescription>{formatNumber(workspace.clarificationIds.length, locale)}</CardDescription></CardHeader>
            <CardContent>{workspace.clarificationIds.length ? <ul className="space-y-2">{workspace.clarificationIds.map((id) => <li key={id} className="rounded-md border px-3 py-2 text-sm"><bdi dir="ltr">{id}</bdi></li>)}</ul> : <p className="text-muted-foreground text-sm">{copy.noClarifications}</p>}</CardContent>
          </Card>
        </>
      )}
      <p className="text-muted-foreground text-xs">{copy.tenderId}: <bdi dir="ltr">{workspace.packageId}</bdi></p>
    </div>
  );
}
