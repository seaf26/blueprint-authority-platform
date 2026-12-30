"use client";

import { useEffect, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { PageSection } from "@/components/app/page-frame";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  monthText,
  OVERTIME_API,
  type OvertimePersonMonth,
  overtimePersonPage,
  overtimeRequestPage,
} from "@/lib/company/overtime";
import { dayText, sendPeople } from "@/lib/company/people";
import { fill, joinFacts } from "@/lib/i18n/company-attendance-copy";
import { companyOvertimeCopy, overtimeError, timeText } from "@/lib/i18n/company-overtime-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { ReasonDialog } from "../../../../../leave/requests/[requestId]/reason-dialog";
import { type Message, MessageLine, tapClass } from "../../../../../people/form-parts";
import { clockRange, OvertimeHistory, StageBadge } from "../../../../overtime-parts";
import { CheckState, MonthLinks, TotalsList } from "../../../month-parts";

/** The total, the days it is made of, and for HR the check. */
export function PersonMonth({
  initial,
  locale,
}: {
  readonly initial: OvertimePersonMonth;
  readonly locale: DashboardLocale;
}) {
  const copy = companyOvertimeCopy[locale];
  const router = useRouter();
  const [data, setData] = useState(initial);
  const [reopening, setReopening] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [pending, setPending] = useState(false);
  useEffect(() => setData(initial), [initial]);

  async function step(action: "check" | "reopen", body: Record<string, unknown>, done: string) {
    setPending(true);
    setMessage(null);
    const result = await sendPeople<OvertimePersonMonth>(
      `${OVERTIME_API}/months/${data.month}/people/${data.person.id}/${action}`,
      "POST",
      { ...body, recordVersion: data.recordVersion },
    );
    setPending(false);
    if (result.ok) {
      setData(result.data);
      setReopening(false);
      setMessage({ kind: "ok", text: done });
      return null;
    }
    if (result.status === 409) router.refresh();
    return overtimeError(copy, result.status, result.code);
  }

  return (
    <>
      <MonthLinks
        href={(month) => overtimePersonPage(month, data.person.id)}
        locale={locale}
        month={data.month}
        thisMonth={data.thisMonth}
      />
      <MessageLine message={message} />
      <PageSection title={monthText(data.month, locale)}>
        {data.days.length === 0 ? (
          <p className="text-sm">{copy.monthEmpty}</p>
        ) : (
          <div className="grid max-w-md gap-4">
            <TotalsList locale={locale} totals={data.totals} />
            <CheckState line={data} locale={locale} most={data.most} />
            {data.hasEnded || data.isMe ? null : <p className="text-muted-foreground text-sm">{copy.monthNotEnded}</p>}
            {data.mayCheck ? (
              <Button
                type="button"
                className={`${tapClass} w-fit`}
                disabled={pending}
                onClick={async () => {
                  const problem = await step("check", { total: data.totals.total }, copy.checkedDone);
                  if (problem) setMessage({ kind: "error", text: problem });
                }}
              >
                {fill(copy.check, { total: timeText(data.totals.total, locale) })}
              </Button>
            ) : null}
            {data.mayReopen ? (
              <Button
                type="button"
                className={`${tapClass} w-fit`}
                disabled={pending}
                variant="outline"
                onClick={() => setReopening(true)}
              >
                {copy.reopen}
              </Button>
            ) : null}
          </div>
        )}
      </PageSection>
      {data.days.length > 0 ? (
        <PageSection title={copy.days}>
          <ul className="grid gap-3 md:grid-cols-2">
            {data.days.map((entry) => {
              const day = dayText(entry.day, locale);
              const notes = [
                ...(entry.agreedBefore === false ? [copy.late] : []),
                ...(entry.overLimit ? [copy.aboveLimit] : []),
              ];
              return (
                <li key={entry.id} className="grid content-start gap-2 rounded-lg border p-3 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="font-semibold">{day}</p>
                    <StageBadge entry={entry} locale={locale} />
                  </div>
                  <p>
                    <bdi>{joinFacts([copy.kinds[entry.kind], clockRange(entry.from, entry.to, locale)], locale)}</bdi>
                  </p>
                  {entry.state === "agreed" ? (
                    <p className="font-medium">
                      {copy.countsAs}: {timeText(entry.hours.total, locale)}
                    </p>
                  ) : null}
                  {notes.length > 0 ? <p className="text-warning text-xs">{joinFacts(notes, locale)}</p> : null}
                  <Link
                    aria-label={`${copy.open}: ${day}`}
                    className={buttonVariants({ variant: "outline", className: `${tapClass} w-fit` })}
                    href={overtimeRequestPage(entry.id)}
                    prefetch={false}
                  >
                    {copy.open}
                  </Link>
                </li>
              );
            })}
          </ul>
        </PageSection>
      ) : null}
      <OvertimeHistory locale={locale} steps={data.history} />
      {reopening ? (
        <ReasonDialog
          action={copy.reopen}
          hint={copy.reopenHint}
          locale={locale}
          title={copy.reopenTitle}
          onClose={() => setReopening(false)}
          onSend={(reason) => step("reopen", { reason }, copy.reopenedDone)}
        />
      ) : null}
    </>
  );
}
