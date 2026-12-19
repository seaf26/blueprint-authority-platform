import type { ReactNode } from "react";

import Link from "next/link";

import { OpeningCountdown } from "@/components/tender/opening-countdown";
import { cn } from "cn";
import { Check } from "lucide-react";

import { PageHeader } from "@/components/app/page-header";
import { BlockerHelp } from "@/components/blocker-help";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { type DashboardLocale, dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import { onboardingMessages } from "@/lib/i18n/onboarding-copy";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import { tenderOpeningBlocker } from "@/lib/i18n/tender-blocker-copy";
import { type TenderHubCopy, tenderHubCopy } from "@/lib/i18n/tender-hub-copy";
import { prequalQuestionsCopy } from "@/lib/tender/prequal-questions";
import type { TenderStatusWorkspace } from "@/server/auth/dashboard-data.mjs";

import { StatCards } from "../../../_components/stat-cards";
import type { LetterData } from "../letter-of-award/letter-of-award-response";
import type { OpeningSessionData } from "../opening-session/opening-session-workspace";
import {
  currentTenderStep,
  minutesConfirmations,
  scoredBids,
  TENDER_STEPS,
  type TenderStepId,
  type TenderStepState,
  tenderSteps,
} from "./tender-overview.mjs";

type OwnerStatus = Extract<TenderStatusWorkspace, { audience: "owner" }>;

function money(minor: number, currency: string, locale: DashboardLocale) {
  const amount = (minor / 100).toLocaleString(locale === "ar" ? "ar-EG" : "en-GB", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${amount} ${currency}`;
}

/** Stitch's W-03 tender record for the Owner side, built only from records this viewer may read. */
export function OwnerTenderHub({
  locale,
  timeZone,
  tenderId,
  projectId,
  projectLabel,
  status,
  opening,
  letter,
  now,
  accessCard = null,
  deadlineForm = null,
  questionsCloseAt,
  questionsDeadlineForm = null,
}: {
  locale: DashboardLocale;
  timeZone: string;
  tenderId: string;
  projectId: string;
  projectLabel: string | null;
  status: OwnerStatus | null;
  opening: OpeningSessionData | null;
  letter: LetterData | null;
  now: number;
  accessCard?: ReactNode;
  deadlineForm?: ReactNode;
  /** undefined = not known or not applicable; null = questions were never opened. */
  questionsCloseAt?: string | null;
  questionsDeadlineForm?: ReactNode;
}) {
  const copy = dashboardMessages[locale].tenderStatus.hub;
  const statusCopy = dashboardMessages[locale].tenderStatus;
  const hub = tenderHubCopy[locale];
  const format = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB");
  const steps = tenderSteps(status, opening, now);
  const current = currentTenderStep(steps);
  const confirmations = minutesConfirmations(opening);
  const scored = scoredBids(opening);
  const letterAward = opening?.letter_of_award ?? null;
  const date = (value: string) => formatProjectDateTime(value, locale, timeZone);
  const tenderPath = `/dashboard/tenders/${encodeURIComponent(tenderId)}`;

  // A figure the viewer cannot read shows a dash, with the reason underneath.
  const hidden = "—";
  let bidsValue: string = hidden;
  let bidsNote: string | undefined = copy.notVisible;
  if (opening?.session) {
    bidsValue = format.format(opening.session.bid_count);
    bidsNote = copy.statBidsNoteOpened;
  } else if (status) {
    bidsValue = format.format(status.counts.bidSubmitted);
    bidsNote = copy.statBidsNoteSealed;
  }

  let minutesValue: string = hidden;
  if (opening) {
    if (!opening.minutes) minutesValue = copy.statMinutesNone;
    else if (opening.minutes.final) minutesValue = copy.statMinutesFinal;
    else minutesValue = interpolate(copy.statMinutesDraft, { version: format.format(opening.minutes.version) });
  }

  let letterValue: string = hidden;
  if (opening) {
    if (!letterAward) letterValue = copy.statLetterNone;
    else if (letterAward.state === "accepted") letterValue = copy.statLetterAccepted;
    else if (letterAward.state === "declined") letterValue = copy.statLetterDeclined;
    else letterValue = copy.statLetterIssued;
  }

  const openingNote = opening ? undefined : copy.notVisible;
  const minutesNote = opening?.minutes
    ? interpolate(copy.statMinutesNote, {
        confirmed: format.format(confirmations.confirmed),
        total: format.format(confirmations.total),
      })
    : openingNote;
  const letterNote = letterAward ? money(letterAward.amount_minor, letterAward.currency, locale) : openingNote;
  const next = nextStep({ hub, format, status, opening, letterAward, confirmations, date, now, tenderPath, projectId });

  return (
    <>
      <PageHeader
        locale={locale}
        breadcrumb={[{ label: copy.backOpenings, href: "/dashboard/tenders/openings" }, { label: copy.title }]}
        title={copy.title}
        description={copy.description}
        meta={
          <>
            <span className="border-foreground rounded-full border px-3 py-1 text-xs font-medium">
              {current ? interpolate(copy.phase, { step: copy.steps[current] }) : copy.phaseDone}
            </span>
            {projectLabel ? (
              <span>
                {copy.project}:{" "}
                <Link
                  className="text-foreground font-medium underline-offset-4 hover:underline"
                  href={`/dashboard/projects/${encodeURIComponent(projectId)}`}
                >
                  <bdi dir="auto">{projectLabel}</bdi>
                </Link>
              </span>
            ) : null}
          </>
        }
        actions={
          opening ? (
            <Button asChild>
              <Link href={`${tenderPath}/opening-session`}>{copy.openSession}</Link>
            </Button>
          ) : null
        }
      />

      <div className="flex flex-wrap items-start gap-6">
        <aside className="flex min-w-0 flex-[1_1_260px] flex-col gap-4 lg:max-w-xs">
          <section aria-labelledby="tender-steps-title" className="bg-card rounded-xl border p-4">
            <h2 id="tender-steps-title" className="text-base font-semibold">
              {copy.stepsTitle}
            </h2>
            <ol className="mt-3 space-y-1">
              {TENDER_STEPS.map((step, index) => (
                <TenderStepRow
                  key={step}
                  locale={locale}
                  number={format.format(index + 1)}
                  step={step}
                  state={steps[step]}
                  isCurrent={step === current}
                  detail={stepDetail(step, { copy, format, status, opening, letterAward, confirmations, scored, date })}
                />
              ))}
            </ol>
          </section>
          {status ? (
            <section aria-labelledby="tender-dates-title" className="bg-card rounded-xl border p-4">
              <h2 id="tender-dates-title" className="text-base font-semibold">
                {hub.datesTitle}
              </h2>
              <dl className="mt-3 space-y-2 text-sm">
                {(
                  [
                    [hub.prequalCloses, status.deadlines.prequalification],
                    [hub.bidDeadline, status.deadlines.bid],
                    [hub.opening, status.deadlines.opening],
                  ] as const
                ).map(([label, value]) => (
                  <div key={label} className="flex flex-wrap justify-between gap-x-3">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="font-medium tabular-nums">{date(value)}</dd>
                  </div>
                ))}
                {questionsCloseAt === undefined ? null : (
                  <div className="flex flex-wrap justify-between gap-x-3">
                    <dt className="text-muted-foreground">{hub.questionsClose}</dt>
                    <dd className="font-medium tabular-nums">
                      {questionsCloseAt ? date(questionsCloseAt) : hub.questionsNotOpened}
                    </dd>
                  </div>
                )}
              </dl>
              {questionsDeadlineForm ? (
                <details className="mt-4 border-t pt-3">
                  <summary className="flex min-h-10 cursor-pointer items-center text-sm font-medium">
                    {hub.extendQuestions}
                  </summary>
                  <div className="mt-3">{questionsDeadlineForm}</div>
                </details>
              ) : null}
              {deadlineForm ? (
                <details className="mt-4 border-t pt-3">
                  <summary className="flex min-h-10 cursor-pointer items-center text-sm font-medium">
                    {hub.extendDeadline}
                  </summary>
                  <div className="mt-3">{deadlineForm}</div>
                </details>
              ) : null}
            </section>
          ) : null}
        </aside>

        <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-6">
          <NextStepPanel locale={locale} label={hub.nextLabel} step={next} />

          <StatCards
            label={copy.statsLabel}
            cards={[
              {
                id: "bidders",
                label: copy.statBidders,
                value: status ? format.format(status.counts.registered) : hidden,
                note: status
                  ? interpolate(copy.statBiddersNote, {
                      qualified: format.format(status.counts.qualified),
                      disqualified: format.format(status.counts.disqualified),
                    })
                  : copy.notVisible,
              },
              { id: "bids", label: copy.statBids, value: bidsValue, note: bidsNote },
              { id: "minutes", label: copy.statMinutes, value: minutesValue, note: minutesNote },
              { id: "letter", label: copy.statLetter, value: letterValue, note: letterNote },
            ]}
          />

          <Tabs defaultValue={opening?.session ? "bids" : "companies"} aria-label={hub.tabsLabel}>
            <TabsList variant="line" className="flex-wrap">
              <TabsTrigger value="companies">{hub.tabs.companies}</TabsTrigger>
              <TabsTrigger value="questions">
                {hub.tabs.questions}
                {status && status.pendingItems.length > 0 ? ` (${format.format(status.pendingItems.length)})` : ""}
              </TabsTrigger>
              <TabsTrigger value="bids">{hub.tabs.bids}</TabsTrigger>
            </TabsList>

            <TabsContent value="companies" className="space-y-6">
              {status ? (
                <Card>
                  <CardHeader>
                    <CardTitle>{hub.countsTitle}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <dl className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
                      {(
                        [
                          ["registered", status.counts.registered],
                          ["qualified", status.counts.qualified],
                          ["disqualified", status.counts.disqualified],
                          ["bidSubmitted", status.counts.bidSubmitted],
                          ["noBidQualified", status.counts.noBidQualified],
                        ] as const
                      ).map(([key, count]) => (
                        <div key={key}>
                          <dt className="text-muted-foreground text-sm">{statusCopy[key]}</dt>
                          <dd className="text-xl font-semibold tabular-nums">{format.format(count)}</dd>
                        </div>
                      ))}
                    </dl>
                    {opening?.session ? null : <p className="text-muted-foreground text-sm">{hub.namesHidden}</p>}
                    <Button asChild variant="outline">
                      <Link href={`${tenderPath}/evaluation`}>{hub.reviewPrequal}</Link>
                    </Button>
                  </CardContent>
                </Card>
              ) : (
                <p className="text-muted-foreground text-sm">{copy.notVisible}</p>
              )}
              {accessCard}
            </TabsContent>

            <TabsContent value="questions">
              <Card>
                <CardContent className="space-y-4 pt-6">
                  {status && status.pendingItems.length > 0 ? (
                    <ul className="divide-y">
                      {status.pendingItems.map((item) => (
                        <li
                          key={`${item.kind}-${item.recordId}`}
                          className="flex flex-wrap items-center justify-between gap-3 py-3"
                        >
                          <div>
                            <p className="font-medium">{statusCopy[item.kind]}</p>
                            <p className="text-muted-foreground text-sm">
                              {hub.pendingWith}: {statusCopy.accountablePartyValues[item.accountableParty]} ·{" "}
                              {interpolate(statusCopy.age, { minutes: format.format(item.ageMinutes) })}
                            </p>
                          </div>
                          <Button asChild size="sm" variant="outline">
                            <Link href={item.kind === "addendum" ? `${tenderPath}/addenda` : `${tenderPath}/questions`}>
                              {item.kind === "addendum" ? hub.openAddenda : hub.openQuestions}
                            </Link>
                          </Button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {status && status.pendingItems.length === 0 ? (
                    <p className="text-muted-foreground text-sm">{statusCopy.noPendingItems}</p>
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                    <Button asChild variant="outline">
                      <Link href={`${tenderPath}/questions`}>{prequalQuestionsCopy[locale].questionsLink}</Link>
                    </Button>
                    <Button asChild variant="outline">
                      <Link href={`${tenderPath}/addenda`}>{copy.addenda}</Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="bids" className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>{copy.bidsTitle}</CardTitle>
                  <CardDescription>
                    {copy.bidsDescription}
                    {typeof opening?.technical_pass_mark_percentage === "number"
                      ? ` ${interpolate(copy.passMark, { mark: format.format(opening.technical_pass_mark_percentage) })}.`
                      : null}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {opening?.session && opening.bids.length > 0 ? (
                    <BidderTable locale={locale} opening={opening} letter={letterAward} date={date} />
                  ) : (
                    <p className="text-muted-foreground text-sm">{copy.bidsSealed}</p>
                  )}
                </CardContent>
              </Card>
              {opening ? (
                <div className="grid gap-6 xl:grid-cols-2">
                  <CommitteeCard
                    locale={locale}
                    opening={opening}
                    date={date}
                    tenderId={tenderId}
                    projectId={projectId}
                    bidDeadline={status ? date(status.deadlines.bid) : null}
                  />
                  <AwardCard locale={locale} opening={opening} letter={letter} date={date} projectId={projectId} />
                </div>
              ) : null}
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </>
  );
}

type DetailContext = {
  copy: (typeof dashboardMessages)[DashboardLocale]["tenderStatus"]["hub"];
  format: Intl.NumberFormat;
  status: OwnerStatus | null;
  opening: OpeningSessionData | null;
  letterAward: OpeningSessionData["letter_of_award"];
  confirmations: { confirmed: number; total: number };
  scored: { scored: number; total: number };
  date: (value: string) => string;
};

function stepDetail(step: TenderStepId, context: DetailContext): string | null {
  const { copy, format, status, opening, letterAward, confirmations, scored, date } = context;
  switch (step) {
    case "documents":
      if (status) return status.stage === "draft" ? copy.stepDocumentsDraft : copy.stepDocuments;
      return opening?.session ? copy.stepDocuments : null;
    case "addenda":
      if (!status) return null;
      return status.pendingItems.length > 0
        ? interpolate(copy.stepAddenda, { count: format.format(status.pendingItems.length) })
        : copy.stepAddendaNone;
    case "sealedBids":
      if (opening?.session)
        return interpolate(copy.stepSealedCount, { count: format.format(opening.session.bid_count) });
      return status ? interpolate(copy.stepSealed, { date: date(status.deadlines.bid) }) : null;
    case "opening":
      if (!opening) return null;
      if (opening.minutes?.final) return copy.stepOpeningDone;
      if (opening.minutes)
        return interpolate(copy.stepOpeningConfirm, {
          confirmed: format.format(confirmations.confirmed),
          total: format.format(confirmations.total),
        });
      return opening.session ? null : copy.stepOpeningNotHeld;
    case "evaluation":
      return opening?.session
        ? interpolate(copy.stepEvaluation, { scored: format.format(scored.scored), total: format.format(scored.total) })
        : null;
    case "award":
      if (!opening) return null;
      if (!letterAward) return copy.stepAwardNone;
      if (letterAward.state === "accepted")
        return interpolate(copy.stepAwardAccepted, { company: letterAward.company_label });
      if (letterAward.state === "declined") return copy.stepAwardDeclined;
      return copy.stepAwardPending;
    default:
      return null;
  }
}

function TenderStepRow({
  locale,
  number,
  step,
  state,
  isCurrent,
  detail,
}: {
  locale: DashboardLocale;
  number: string;
  step: TenderStepId;
  state: TenderStepState;
  isCurrent: boolean;
  detail: string | null;
}) {
  const copy = dashboardMessages[locale].tenderStatus.hub;
  return (
    <li
      aria-current={isCurrent ? "step" : undefined}
      className={cn("flex gap-3 rounded-lg p-2", isCurrent && "border-foreground bg-background border-2")}
    >
      <span
        className={cn(
          "inline-flex size-7 flex-none items-center justify-center rounded-full border text-xs font-semibold tabular-nums",
          state === "complete" && "border-foreground bg-foreground text-background",
          state === "unknown" && "border-dashed",
        )}
      >
        {state === "complete" ? <Check aria-hidden="true" className="size-4" /> : number}
      </span>
      <div className="min-w-0">
        <p className={cn("text-sm leading-5", isCurrent ? "font-semibold" : "font-medium")}>{copy.steps[step]}</p>
        <p className="text-muted-foreground text-xs leading-5">{copy.stepStates[state]}</p>
        {detail ? (
          <p className="text-muted-foreground text-xs leading-5" dir="auto">
            {detail}
          </p>
        ) : null}
      </div>
    </li>
  );
}

type NextStep = { title: string; body: string; action?: string; href?: string; countdownTo?: string };

/** The one thing the tender is waiting on, worked out only from records this viewer may read. */
function nextStep({
  hub,
  format,
  status,
  opening,
  letterAward,
  confirmations,
  date,
  now,
  tenderPath,
  projectId,
}: {
  hub: TenderHubCopy;
  format: Intl.NumberFormat;
  status: OwnerStatus | null;
  opening: OpeningSessionData | null;
  letterAward: OpeningSessionData["letter_of_award"];
  confirmations: { confirmed: number; total: number };
  date: (value: string) => string;
  now: number;
  tenderPath: string;
  projectId: string;
}): NextStep {
  const n = hub.next;
  const sessionPath = `${tenderPath}/opening-session`;
  if (letterAward?.state === "accepted") {
    const contract = opening?.contract_id
      ? `/dashboard/projects/${encodeURIComponent(projectId)}/contracts/${encodeURIComponent(opening.contract_id)}/draft`
      : undefined;
    // No draft yet: the form that starts it sits at the bottom of the opening session page.
    const start = !contract && opening ? `${sessionPath}#start-contract` : undefined;
    return {
      title: n.accepted.title,
      body: interpolate(n.accepted.body, { company: letterAward.company_label }),
      action: contract ? n.accepted.action : start ? n.accepted.start : undefined,
      href: contract ?? start,
    };
  }
  if (letterAward?.state === "declined") return { ...n.declined, href: sessionPath };
  if (letterAward)
    return { title: n.letter.title, body: interpolate(n.letter.body, { company: letterAward.company_label }) };
  if (opening?.minutes?.final) return { ...n.evaluate, href: sessionPath };
  if (opening?.session) {
    return {
      title: n.minutes.title,
      body: interpolate(n.minutes.body, {
        confirmed: format.format(confirmations.confirmed),
        total: format.format(confirmations.total),
      }),
      action: n.minutes.action,
      href: sessionPath,
    };
  }
  if (status?.stage === "draft") return n.draft;
  if (status) {
    const undecided = status.counts.registered - status.counts.qualified - status.counts.disqualified;
    if (undecided > 0 && Date.parse(status.deadlines.prequalification) > now) {
      return {
        title: n.prequal.title,
        body: interpolate(n.prequal.body, {
          count: format.format(undecided),
          date: date(status.deadlines.prequalification),
        }),
        action: n.prequal.action,
        href: `${tenderPath}/evaluation`,
      };
    }
    if (status.pendingItems.length > 0) {
      return {
        title: n.questions.title,
        body: interpolate(n.questions.body, { count: format.format(status.pendingItems.length) }),
        action: n.questions.action,
        href: `${tenderPath}/questions`,
      };
    }
    if (Date.parse(status.deadlines.bid) > now) {
      return {
        title: n.bidding.title,
        body: interpolate(n.bidding.body, {
          count: format.format(status.counts.bidSubmitted),
          date: date(status.deadlines.bid),
        }),
        countdownTo: opening?.opens_at ?? status.deadlines.opening,
      };
    }
  }
  if (opening || status)
    return {
      ...n.open,
      href: opening ? sessionPath : undefined,
      action: opening ? n.open.action : undefined,
      countdownTo: opening?.opens_at ?? status?.deadlines.opening,
    };
  return n.unknown;
}

function NextStepPanel({ locale, label, step }: { locale: DashboardLocale; label: string; step: NextStep }) {
  return (
    <section
      aria-labelledby="tender-next-step"
      className="bg-foreground text-background flex flex-col gap-3 rounded-xl p-6 sm:p-8"
    >
      <p className="text-sm opacity-80">{label}</p>
      <h2 id="tender-next-step" className="text-2xl font-semibold leading-snug">
        {step.title}
      </h2>
      <p className="max-w-2xl text-sm leading-6 opacity-90">{step.body}</p>
      {step.countdownTo ? <OpeningCountdown locale={locale} opensAt={step.countdownTo} /> : null}
      {step.action && step.href ? (
        <div>
          <Button asChild variant="secondary">
            <Link href={step.href}>{step.action}</Link>
          </Button>
        </div>
      ) : null}
    </section>
  );
}

function BidderTable({
  locale,
  opening,
  letter,
  date,
}: {
  locale: DashboardLocale;
  opening: OpeningSessionData;
  letter: OpeningSessionData["letter_of_award"];
  date: (value: string) => string;
}) {
  const copy = dashboardMessages[locale].tenderStatus.hub;
  const percent = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    style: "percent",
    maximumFractionDigits: 1,
  });
  const awardedCompany = letter && letter.state !== "declined" ? letter.company_label : null;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-muted-foreground border-b text-xs uppercase tracking-wide">
            <th className="py-3 pe-4 text-start font-medium">{copy.columnBidder}</th>
            <th className="py-3 pe-4 text-start font-medium">{copy.columnReceived}</th>
            <th className="py-3 pe-4 text-start font-medium">{copy.columnTechnical}</th>
            <th className="py-3 pe-4 text-start font-medium">{copy.columnPrice}</th>
            <th className="py-3 text-start font-medium">{copy.columnResult}</th>
          </tr>
        </thead>
        <tbody>
          {opening.bids.map((bid) => {
            const awarded = awardedCompany !== null && bid.company_label === awardedCompany;
            let passLine: string | null = null;
            if (bid.meets_pass_mark === true) passLine = copy.meetsPassMark;
            else if (bid.meets_pass_mark === false) passLine = copy.belowPassMark;
            return (
              <tr className={cn("border-b align-top last:border-0", awarded && "bg-muted/50")} key={bid.bid_id}>
                <td className="py-3 pe-4 font-medium">
                  <bdi dir="auto">{bid.company_label}</bdi>
                </td>
                <td className="py-3 pe-4 tabular-nums">{date(bid.received_at)}</td>
                <td className="py-3 pe-4">
                  {bid.technical_score_percentage === null ? (
                    <span className="text-muted-foreground">{copy.notScored}</span>
                  ) : (
                    <>
                      <span className="font-medium tabular-nums">
                        {percent.format(bid.technical_score_percentage / 100)}
                      </span>
                      {passLine ? (
                        <span
                          className={cn(
                            "block text-xs",
                            bid.meets_pass_mark === false ? "font-semibold" : "text-muted-foreground",
                          )}
                        >
                          {passLine}
                        </span>
                      ) : null}
                    </>
                  )}
                </td>
                <td className="py-3 pe-4 tabular-nums">
                  {bid.minutes_entry ? (
                    <bdi dir="ltr">{money(bid.minutes_entry.total_minor, bid.minutes_entry.currency, locale)}</bdi>
                  ) : (
                    <span className="text-muted-foreground">{copy.notInMinutes}</span>
                  )}
                </td>
                <td className="py-3">
                  {awarded ? (
                    <span className="border-foreground bg-foreground text-background inline-block whitespace-nowrap rounded-sm border px-1.5 py-0.5 text-xs">
                      {copy.awarded}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function CommitteeCard({
  locale,
  opening,
  date,
  tenderId,
  projectId,
  bidDeadline,
}: {
  locale: DashboardLocale;
  opening: OpeningSessionData;
  date: (value: string) => string;
  tenderId: string;
  projectId: string;
  bidDeadline: string | null;
}) {
  const copy = dashboardMessages[locale].tenderStatus.hub;
  const session = onboardingMessages[locale].tenderAward;
  const format = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB");
  const blockers = opening.blockers.filter((blocker) => blocker !== "already-opened");
  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.committeeTitle}</CardTitle>
        <CardDescription>
          {opening.session
            ? interpolate(copy.committeeOpenedAt, {
                date: date(opening.session.opened_at),
                count: format.format(opening.session.bid_count),
              })
            : copy.committeeNotOpened}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {opening.session ? null : (
          <OpeningBlockers
            locale={locale}
            blockers={blockers}
            tenderId={tenderId}
            projectId={projectId}
            bidDeadline={bidDeadline}
          />
        )}
        {opening.minutes ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-medium">{copy.attendeesTitle}</p>
              <span
                className={cn(
                  "rounded-full border px-2.5 py-0.5 text-xs",
                  opening.minutes.final && "border-foreground bg-foreground text-background",
                )}
              >
                {opening.minutes.final ? session.minutes.final : session.minutes.notFinal}
              </span>
            </div>
            <p className="text-muted-foreground text-xs">
              {interpolate(copy.minutesVersion, { version: format.format(opening.minutes.version) })}
            </p>
            <ul className="divide-y rounded-md border">
              {opening.minutes.attendees.map((attendee) => (
                <li className="flex items-center justify-between gap-3 px-3 py-2" key={attendee.account_id}>
                  <bdi dir="auto">{attendee.label}</bdi>
                  <span className={cn("text-xs", attendee.confirmed ? "font-medium" : "text-muted-foreground")}>
                    {attendee.confirmed ? session.minutes.confirmed : session.minutes.pending}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {opening.session && !opening.minutes ? <p className="text-muted-foreground">{session.minutes.none}</p> : null}
      </CardContent>
    </Card>
  );
}

/** Owner decision 17 Dec 2026: why the bids cannot be opened yet, with the fix or who can fix it. Passive list, so nobody is told. */
function OpeningBlockers({
  locale,
  blockers,
  tenderId,
  projectId,
  bidDeadline,
}: {
  locale: DashboardLocale;
  blockers: readonly string[];
  tenderId: string;
  projectId: string;
  bidDeadline: string | null;
}) {
  const labels = onboardingMessages[locale].tenderAward.session.blockers;
  if (blockers.length === 0) {
    return <p className="text-muted-foreground">{dashboardMessages[locale].tenderStatus.hub.committeeNoBlockers}</p>;
  }
  return (
    <BlockerHelp
      bare
      projectId={projectId}
      blockers={blockers.map((blocker) =>
        tenderOpeningBlocker(blocker, {
          locale,
          tenderId,
          bidDeadline,
          fallback: labels[blocker as keyof typeof labels],
        }),
      )}
    />
  );
}

function AwardCard({
  locale,
  opening,
  letter,
  date,
  projectId,
}: {
  locale: DashboardLocale;
  opening: OpeningSessionData;
  letter: LetterData | null;
  date: (value: string) => string;
  projectId: string;
}) {
  const copy = dashboardMessages[locale].tenderStatus.hub;
  const award = opening.letter_of_award;
  let contractorAnswer: string = copy.awardWaiting;
  if (award?.state === "accepted")
    contractorAnswer = letter?.responded_at
      ? interpolate(copy.awardAccepted, { date: date(letter.responded_at) })
      : copy.stepStates.complete;
  if (award?.state === "declined")
    contractorAnswer = letter?.responded_at
      ? interpolate(copy.awardDeclined, { date: date(letter.responded_at) })
      : copy.stepAwardDeclined;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.awardTitle}</CardTitle>
        <CardDescription>{copy.awardRule}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {award ? (
          <>
            <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground text-xs">{copy.awardedCompany}</dt>
                <dd className="font-medium">
                  <bdi dir="auto">{award.company_label}</bdi>
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-xs">{copy.awardAmount}</dt>
                <dd className="font-medium tabular-nums">
                  <bdi dir="ltr">{money(award.amount_minor, award.currency, locale)}</bdi>
                </dd>
              </div>
              {award.reason ? (
                <div className="sm:col-span-2">
                  <dt className="text-muted-foreground text-xs">{copy.awardReason}</dt>
                  <dd dir="auto">{award.reason}</dd>
                </div>
              ) : null}
            </dl>
            <ol className="space-y-2">
              <li className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3">
                <span className="font-medium">{copy.awardSlotOwner}</span>
                <span className="border-foreground bg-foreground text-background rounded-sm border px-1.5 py-0.5 text-xs">
                  {letter ? interpolate(copy.awardIssued, { date: date(letter.awarded_at) }) : copy.stepStates.complete}
                </span>
              </li>
              <li
                className={cn(
                  "flex flex-wrap items-center justify-between gap-2 rounded-md border p-3",
                  award.state === "issued" && "border-foreground border-2",
                )}
              >
                <span className="font-medium">{copy.awardSlotContractor}</span>
                <span
                  className={cn(
                    "rounded-sm border px-1.5 py-0.5 text-xs",
                    award.state === "accepted" && "border-foreground bg-foreground text-background",
                    award.state === "declined" && "border-foreground font-semibold",
                  )}
                >
                  {contractorAnswer}
                </span>
              </li>
            </ol>
            {award.state === "declined" && award.response_reason ? (
              <p className="text-muted-foreground" dir="auto">
                {award.response_reason}
              </p>
            ) : null}
            {opening.contract_id ? (
              <Button asChild size="sm" variant="outline">
                <Link
                  href={`/dashboard/projects/${encodeURIComponent(projectId)}/contracts/${encodeURIComponent(opening.contract_id)}/draft`}
                >
                  {copy.openContract}
                </Link>
              </Button>
            ) : null}
          </>
        ) : (
          <p className="text-muted-foreground">{copy.awardNone}</p>
        )}
      </CardContent>
    </Card>
  );
}
