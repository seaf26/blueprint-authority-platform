"use client";

import { type ReactNode, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { PageSection } from "@/components/app/page-frame";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  monthText,
  type OvertimeAsked,
  type OvertimeOverview,
  overtimeMonthPage,
  overtimePersonPage,
} from "@/lib/company/overtime";
import { personName } from "@/lib/company/people";
import { amountText, fill, joinFacts } from "@/lib/i18n/company-attendance-copy";
import { companyOvertimeCopy } from "@/lib/i18n/company-overtime-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { type Message, MessageLine, tapClass } from "../people/form-parts";
import { AskDialog } from "./ask-dialog";
import { OvertimeList } from "./overtime-parts";

/** What waits for the reader first, then their own overtime and their team, then what is coming up. */
export function OvertimeWorkspace({
  overview,
  locale,
}: {
  readonly overview: OvertimeOverview;
  readonly locale: DashboardLocale;
}) {
  const copy = companyOvertimeCopy[locale];
  const router = useRouter();
  const [asking, setAsking] = useState<"me" | "team" | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [skipped, setSkipped] = useState<OvertimeAsked["skipped"]>([]);
  const { me, team } = overview;

  function open(who: "me" | "team") {
    setMessage(null);
    setSkipped([]);
    setAsking(who);
  }

  const opener = (who: "me" | "team"): ReactNode => (
    <Button type="button" className={tapClass} onClick={() => open(who)}>
      {who === "me" ? copy.ask : copy.arrange}
    </Button>
  );

  return (
    <>
      {overview.hasRules ? null : <p className="bg-info-bg text-info rounded-md px-3 py-2 text-sm">{copy.noRules}</p>}
      <MessageLine message={message} />
      {skipped.length > 0 ? (
        <div className="border-warning/40 bg-warning-bg grid gap-1 rounded-md border px-3 py-2 text-sm" role="alert">
          <p className="font-medium">{copy.skipped}</p>
          <ul className="grid gap-1">
            {skipped.map((person) => (
              <li key={person.id}>
                <bdi>
                  {fill(copy.skipLine, {
                    person: personName(person, locale),
                    why: copy.skipReasons[person.why as keyof typeof copy.skipReasons] ?? copy.errors.failed,
                  })}
                </bdi>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {overview.toAgree.length > 0 ? (
        <PageSection title={copy.toAgree}>
          <OvertimeList withName action={copy.answerIt} locale={locale} requests={overview.toAgree} />
        </PageSection>
      ) : null}
      {overview.toAnswer.length > 0 ? (
        <PageSection title={copy.toAnswer}>
          <OvertimeList withName action={copy.answerIt} locale={locale} requests={overview.toAnswer} />
        </PageSection>
      ) : null}
      {overview.toCheck.length > 0 ? (
        <PageSection title={copy.toCheck}>
          <ul className="grid gap-3 md:grid-cols-2">
            {overview.toCheck.map(({ month, ready, waiting }) => (
              <li key={month} className="grid content-start gap-2 rounded-lg border p-3 text-sm">
                <p className="font-semibold">{monthText(month, locale)}</p>
                {ready > 0 ? <p>{amountText(copy.toCheckReady, ready, locale)}</p> : null}
                {waiting > 0 ? <p>{amountText(copy.toCheckWaiting, waiting, locale)}</p> : null}
                <Link
                  aria-label={`${copy.open}: ${monthText(month, locale)}`}
                  className={buttonVariants({ variant: "outline", className: `${tapClass} w-fit` })}
                  href={overtimeMonthPage(month)}
                  prefetch={false}
                >
                  {copy.open}
                </Link>
              </li>
            ))}
          </ul>
        </PageSection>
      ) : null}
      {team.length > 0 && overview.hasRules ? (
        <PageSection action={opener("team")} title={copy.myTeam}>
          <p className="text-muted-foreground text-sm">{copy.arrangeHint}</p>
        </PageSection>
      ) : null}
      {me ? (
        <PageSection
          action={overview.hasRules && me.managers.length > 0 ? opener("me") : undefined}
          title={copy.myOvertime}
        >
          <div className="grid gap-4">
            <p className="text-muted-foreground text-sm">
              <bdi>
                {me.managers.length > 0
                  ? fill(copy.answeredBy, { who: joinFacts(me.managers, locale) })
                  : copy.nobodyAnswers}
              </bdi>
            </p>
            {me.requests.length > 0 ? (
              <>
                <OvertimeList locale={locale} requests={me.requests} withName={false} />
                <Link
                  className={buttonVariants({ variant: "outline", className: `${tapClass} w-fit` })}
                  href={overtimePersonPage(overview.thisMonth, me.personId)}
                  prefetch={false}
                >
                  {copy.myMonth}
                </Link>
              </>
            ) : (
              <p className="text-sm">{copy.noRequests}</p>
            )}
          </div>
        </PageSection>
      ) : null}
      {overview.toComplete.length > 0 ? (
        <PageSection title={copy.toComplete}>
          <div className="grid gap-3">
            <p className="text-muted-foreground text-sm">{copy.toCompleteHint}</p>
            <OvertimeList withName locale={locale} requests={overview.toComplete} />
          </div>
        </PageSection>
      ) : null}
      {overview.coming.length > 0 ? (
        <PageSection title={copy.coming}>
          <OvertimeList withName locale={locale} requests={overview.coming} />
        </PageSection>
      ) : null}
      {asking ? (
        <AskDialog
          firstDay={overview.firstDay}
          lastDay={overview.lastDay}
          locale={locale}
          personId={asking === "me" ? (me?.personId ?? null) : null}
          team={team}
          today={overview.today}
          onClose={() => setAsking(null)}
          onSent={(result) => {
            const count = result.written.length;
            setMessage(
              asking === "me"
                ? { kind: "ok", text: copy.sent }
                : count > 0
                  ? { kind: "ok", text: amountText(copy.arranged, count, locale) }
                  : null,
            );
            setSkipped(result.skipped);
            setAsking(null);
            router.refresh();
          }}
        />
      ) : null}
    </>
  );
}
