import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import type { Letterhead } from "@/components/print/letterhead";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  type DashboardLocale,
  dashboardMessages,
  interpolate,
  resolveDashboardLocale,
} from "@/lib/i18n/dashboard-locale";
import { permittedProjectDetails, SESSION_COOKIE } from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { WorkspaceHeader } from "../../../_components/workspace-header";
import { csvDateTime } from "../../../projects/[projectId]/design/design-exports.mjs";
import { awardSummary, formatMinor, parseAwardReport, rankBids } from "./award-report.mjs";
import { type AwardBidRow, type AwardFact, PrintableAwardReport } from "./printable-award-report";

type Props = { params: Promise<{ tenderId: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  const copy = dashboardMessages[locale].awardReport;
  return { title: copy.metadataTitle, description: copy.description };
}

/**
 * Stitch "award recommendation report", owner decision 2026-12-06: a printable summary of the opened tender for the
 * award decision, built from the opening-session read the Owner's committee, CEO and procurement manager already see.
 * It does not recommend a bid; the CEO awards on the opening-session page as before.
 */
export default async function Page({ params }: Props) {
  const [{ tenderId }, cookieStore] = await Promise.all([params, cookies()]);
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  if (!UUID.test(tenderId)) return <Notice locale={locale} kind="unavailable" />;
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");

  const result = await onboardingSessionRequest(
    handle,
    "GET",
    `/api/v1/tenders/${encodeURIComponent(tenderId)}/opening-session`,
  );
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  const report = result.status === "ok" ? parseAwardReport(result.data, tenderId) : null;
  if (!report) return <Notice locale={locale} kind="unavailable" />;

  // Project settings give the language and time zone when this person can read the project; otherwise the page
  // keeps their own language and shows times in UTC.
  const project = await permittedProjectDetails(handle, report.projectId);
  if (project.status === "unauthenticated") redirect("/auth/v2/login");
  const settings = project.status === "ready" ? project.project.settings : null;
  locale = settings?.uiLocale ?? locale;
  const timeZone = settings?.timezone ?? "UTC";
  const projectLabel = project.status === "ready" ? project.project.label : null;
  if (!report.openedAt) return <Notice locale={locale} kind="not-opened" tenderId={tenderId} />;
  // The reader's own letterhead and paper layout; the report prints without it if the profile cannot be read.
  const profile = await onboardingSessionRequest(handle, "GET", "/api/v1/company/profile");
  const company = profile.status === "ok" ? (profile.data as Letterhead) : null;

  const copy = dashboardMessages[locale].awardReport;
  const numberLocale = locale === "ar" ? "ar-EG" : "en-GB";
  const number = new Intl.NumberFormat(numberLocale, { maximumFractionDigits: 2 });
  const percent = new Intl.NumberFormat(numberLocale, { style: "percent", maximumFractionDigits: 2 });
  const pct = (value: number) => percent.format(value / 100);
  const when = (iso: string | null) => (iso ? csvDateTime(iso, timeZone) : "—");
  const summary = awardSummary(report);

  const tiles: AwardFact[] = [
    { label: copy.received, value: number.format(summary.received) },
    { label: copy.scored, value: number.format(summary.scored) },
    report.passMark === null
      ? { label: copy.passMarkTile, value: copy.noPassMark }
      : {
          label: interpolate(copy.meetingPassMark, { mark: pct(report.passMark) }),
          value: number.format(summary.meetingPassMark ?? 0),
        },
    { label: copy.priced, value: number.format(summary.priced) },
    {
      label: copy.confirmed,
      value: interpolate(copy.confirmedValue, {
        confirmed: number.format(summary.confirmed),
        total: number.format(summary.attendees),
      }),
    },
  ];

  const bids: AwardBidRow[] = rankBids(report.bids).map((bid) => ({
    id: bid.bidId,
    rank: bid.rank === null ? "—" : number.format(bid.rank),
    company: bid.company,
    received: when(bid.receivedAt),
    score: bid.score === null ? copy.notScored : pct(bid.score),
    passMark: passMarkText(bid.meetsPassMark, bid.score, copy),
    price: bid.price ? formatMinor(bid.price.minor, bid.price.currency, locale) : copy.noPrice,
    difference: differenceText(bid.differencePercent, pct, copy),
    remarks: bid.remarks ?? "",
  }));

  const minutes = report.minutes
    ? {
        heading: interpolate(copy.minutesVersion, {
          version: number.format(report.minutes.version),
          date: when(report.minutes.recordedAt),
        }),
        state: report.minutes.final ? copy.minutesFinal : copy.minutesOpen,
        notes: report.minutes.notes,
        attendees: report.minutes.attendees.map((item, index) => ({
          key: `${index}-${item.label}`,
          label: item.label,
          status: attendeeStatus(item.confirmed, item.confirmedAt && when(item.confirmedAt), copy),
        })),
      }
    : null;

  const letter = report.letter;
  const award: AwardFact[] | null = letter
    ? [
        { label: copy.awardedTo, value: letter.company },
        { label: copy.amount, value: formatMinor(letter.amountMinor, letter.currency, locale) },
        { label: copy.awardedAt, value: when(letter.awardedAt) },
        { label: copy.reason, value: letter.reason ?? "—" },
        ...(letter.differsReason ? [{ label: copy.differsReason, value: letter.differsReason }] : []),
        { label: copy.letterState, value: copy.letterStates[letter.state] },
        ...(letter.respondedAt ? [{ label: copy.respondedAt, value: when(letter.respondedAt) }] : []),
        ...(letter.responseReason ? [{ label: copy.responseReason, value: letter.responseReason }] : []),
      ]
    : null;

  return (
    <PageFrame locale={locale}>
      <WorkspaceHeader
        locale={locale}
        eyebrow={copy.eyebrow}
        title={copy.title}
        description={copy.description}
        action={
          <Button asChild variant="outline">
            <Link href={`/dashboard/tenders/${encodeURIComponent(tenderId)}/opening-session`}>
              {copy.backToSession}
            </Link>
          </Button>
        }
      />
      <PrintableAwardReport
        locale={locale}
        projectId={report.projectId}
        tenderId={report.tenderId}
        facts={[
          { label: copy.tender, value: report.packageNumber ?? "—" },
          { label: copy.project, value: projectLabel ?? "—" },
          { label: copy.openedOn, value: when(report.openedAt) },
          {
            label: copy.passMarkTile,
            value: report.passMark === null ? copy.noPassMark : pct(report.passMark),
          },
        ]}
        printedOn={csvDateTime(new Date().toISOString(), timeZone)}
        timeZoneNote={interpolate(copy.timeZoneNote, { zone: timeZone })}
        tiles={tiles}
        bids={bids}
        minutes={minutes}
        award={award}
        company={company}
      />
    </PageFrame>
  );
}

type Copy = (typeof dashboardMessages)[DashboardLocale]["awardReport"];

function passMarkText(meets: boolean | null, score: number | null, copy: Copy) {
  if (score === null) return copy.notScored;
  if (meets === null) return copy.noMark;
  return meets ? copy.passes : copy.fails;
}

function attendeeStatus(confirmed: boolean, at: string | null, copy: Copy) {
  if (!confirmed) return copy.notConfirmed;
  return at ? interpolate(copy.confirmedAt, { date: at }) : copy.confirmedNoTime;
}

function differenceText(percent: number | null, pct: (value: number) => string, copy: Copy) {
  if (percent === null) return "—";
  if (percent === 0) return copy.lowest;
  return `+${pct(percent)}`;
}

function Notice({
  locale,
  kind,
  tenderId,
}: {
  locale: DashboardLocale;
  kind: "unavailable" | "not-opened";
  tenderId?: string;
}) {
  const copy = dashboardMessages[locale].awardReport;
  return (
    <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto mt-8 w-full max-w-3xl">
      <CardHeader>
        <CardTitle>{kind === "unavailable" ? copy.unavailableTitle : copy.notOpenedTitle}</CardTitle>
        <CardDescription>{kind === "unavailable" ? copy.unavailableBody : copy.notOpenedBody}</CardDescription>
        {tenderId ? (
          <div className="pt-2">
            <Button asChild variant="outline">
              <Link href={`/dashboard/tenders/${encodeURIComponent(tenderId)}/opening-session`}>
                {copy.backToSession}
              </Link>
            </Button>
          </div>
        ) : null}
      </CardHeader>
    </Card>
  );
}
