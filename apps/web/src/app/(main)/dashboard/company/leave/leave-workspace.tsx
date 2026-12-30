"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { PageSection } from "@/components/app/page-frame";
import { Button } from "@/components/ui/button";
import { type LeaveOverview, nameOf, yearText } from "@/lib/company/leave";
import { personName } from "@/lib/company/people";
import { fill, joinFacts } from "@/lib/i18n/company-attendance-copy";
import { companyLeaveCopy, leaveDays } from "@/lib/i18n/company-leave-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { type Message, MessageLine, tapClass } from "../people/form-parts";
import { AskDialog } from "./ask-dialog";
import { leftText, RequestList, rangeText, TaskList } from "./leave-parts";

/** What waits for the reader first, then their own days and requests, then who is away. */
export function LeaveWorkspace({
  overview,
  locale,
}: {
  readonly overview: LeaveOverview;
  readonly locale: DashboardLocale;
}) {
  const copy = companyLeaveCopy[locale];
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const { me } = overview;
  const canAsk = me?.years.some(({ types }) => types.some((type) => type.isOffered)) ?? false;
  // A type that is no longer offered stays only while days of it were used.
  const years = (me?.years ?? []).map(({ year, types }) => ({
    year,
    types: types.filter((type) => type.isOffered || type.taken > 0 || type.waiting > 0),
  }));

  return (
    <>
      {overview.toAgree.length > 0 ? (
        <PageSection title={copy.toAgree}>
          <RequestList withName action={copy.answerIt} locale={locale} requests={overview.toAgree} />
        </PageSection>
      ) : null}
      {overview.toConfirm.length > 0 ? (
        <PageSection title={copy.toConfirm}>
          <RequestList withName action={copy.answerIt} locale={locale} requests={overview.toConfirm} />
        </PageSection>
      ) : null}
      {me ? (
        <PageSection
          title={copy.myLeave}
          action={
            canAsk && me.managers.length > 0 ? (
              <Button
                type="button"
                className={tapClass}
                onClick={() => {
                  setMessage(null);
                  setAsking(true);
                }}
              >
                {copy.ask}
              </Button>
            ) : undefined
          }
        >
          <div className="grid gap-5">
            <MessageLine message={message} />
            {canAsk ? (
              <>
                {years.map(({ year, types }) =>
                  types.length > 0 ? (
                    <div key={year} className="grid gap-2">
                      <h3 className="text-sm font-semibold">{fill(copy.daysOf, { year: yearText(year, locale) })}</h3>
                      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                        {types.map((type) => (
                          <li key={type.typeId} className="grid content-start gap-1 rounded-lg border p-3 text-sm">
                            <span className="font-medium">
                              <bdi>{nameOf(type, locale)}</bdi>
                            </span>
                            <span>{leftText(type, locale)}</span>
                            {type.taken > 0 || type.waiting > 0 ? (
                              <span className="text-muted-foreground text-xs">
                                {joinFacts(
                                  [
                                    ...(type.taken > 0
                                      ? [fill(copy.taken, { count: leaveDays(type.taken, locale) })]
                                      : []),
                                    ...(type.waiting > 0
                                      ? [fill(copy.held, { count: leaveDays(type.waiting, locale) })]
                                      : []),
                                  ],
                                  locale,
                                )}
                              </span>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null,
                )}
                <p className="text-muted-foreground text-sm">
                  <bdi>
                    {me.managers.length > 0
                      ? fill(copy.answeredBy, { who: joinFacts(me.managers, locale) })
                      : copy.nobodyAnswers}
                  </bdi>
                </p>
              </>
            ) : (
              <p className="text-sm">{copy.noTypes}</p>
            )}
            {canAsk || me.requests.length > 0 ? (
              <div className="grid gap-2">
                <h3 className="text-sm font-semibold">{copy.myRequests}</h3>
                {me.requests.length > 0 ? (
                  <RequestList locale={locale} requests={me.requests} withName={false} />
                ) : (
                  <p className="text-muted-foreground text-sm">{copy.noRequests}</p>
                )}
              </div>
            ) : null}
          </div>
        </PageSection>
      ) : null}
      {overview.covering.length > 0 ? (
        <PageSection title={copy.covering}>
          <ul className="grid gap-4">
            {overview.covering.map((entry) => (
              <li key={entry.id} className="grid gap-2">
                <p className="text-sm font-medium">
                  <bdi>
                    {fill(copy.coveringLine, {
                      person: personName(entry.person, locale),
                      range: rangeText(entry.firstDay, entry.lastDay, locale),
                    })}
                  </bdi>
                </p>
                {entry.tasks.length > 0 ? (
                  <TaskList locale={locale} tasks={entry.tasks} />
                ) : (
                  <p className="text-muted-foreground text-sm">{copy.noTasksDue}</p>
                )}
              </li>
            ))}
          </ul>
        </PageSection>
      ) : null}
      {overview.agreed.length > 0 && !overview.isHr ? (
        <PageSection title={copy.agreedByYou}>
          <RequestList withName locale={locale} requests={overview.agreed} />
        </PageSection>
      ) : null}
      {overview.isHr ? (
        <PageSection title={copy.away}>
          {overview.away.length > 0 ? (
            <RequestList withName locale={locale} requests={overview.away} />
          ) : (
            <p className="text-muted-foreground text-sm">{copy.nobodyAway}</p>
          )}
        </PageSection>
      ) : null}
      {asking && me ? (
        <AskDialog
          colleagues={overview.colleagues}
          earliest={overview.earliest}
          forName={null}
          locale={locale}
          personId={me.personId}
          years={me.years}
          onClose={() => setAsking(false)}
          onSent={(_, paperMissing) => {
            setAsking(false);
            setMessage(paperMissing ? { kind: "error", text: copy.sentNoPaper } : { kind: "ok", text: copy.sent });
            router.refresh();
          }}
        />
      ) : null}
    </>
  );
}
