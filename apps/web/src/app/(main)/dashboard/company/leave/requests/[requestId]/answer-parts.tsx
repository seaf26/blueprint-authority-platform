"use client";

import { useState } from "react";

import Link from "next/link";

import { PageSection } from "@/components/app/page-frame";
import { Button, buttonVariants } from "@/components/ui/button";
import { type LeaveRequest, leavePersonPage, yearText } from "@/lib/company/leave";
import { personName } from "@/lib/company/people";
import { fill } from "@/lib/i18n/company-attendance-copy";
import { companyLeaveCopy, leaveDays } from "@/lib/i18n/company-leave-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { FormField, fieldClass, MessageLine, tapClass } from "../../../people/form-parts";
import { CoverSelect } from "../../ask-dialog";
import { TaskList } from "../../leave-parts";

type Props = {
  readonly request: LeaveRequest;
  readonly locale: DashboardLocale;
  readonly pending: boolean;
  /** Sends one step; a problem is shown next to the buttons. */
  readonly onStep: (action: string, body: Record<string, unknown>, done: string) => Promise<string | null>;
  readonly onRefuse: () => void;
};

/** The manager: the tasks due, who covers, and yes or no. */
export function ManagerAnswer({ request, locale, pending, onStep, onRefuse }: Props) {
  const copy = companyLeaveCopy[locale];
  const [cover, setCover] = useState(request.cover?.id ?? "");
  const [seen, setSeen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tasks = request.tasks ?? [];
  const known = request.colleagues.some(({ id }) => id === cover);
  const mustSee = tasks.length > 0 && !known;

  return (
    <PageSection title={copy.yourAnswer}>
      <div className="grid gap-4">
        <p className="text-muted-foreground text-sm">{copy.managerSees}</p>
        <div className="grid gap-2">
          <h3 className="text-sm font-semibold">{copy.tasksDue}</h3>
          {tasks.length > 0 ? <TaskList locale={locale} tasks={tasks} /> : <p className="text-sm">{copy.noTasksDue}</p>}
        </div>
        <div className="max-w-md">
          <FormField hint={copy.coverTold} label={copy.whoCovers}>
            <CoverSelect
              colleagues={request.colleagues}
              disabled={pending}
              locale={locale}
              value={known ? cover : ""}
              onChange={setCover}
            />
          </FormField>
        </div>
        {mustSee ? (
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input
              checked={seen}
              className="size-5 shrink-0"
              type="checkbox"
              onChange={(event) => setSeen(event.target.checked)}
            />
            <span>{copy.uncoveredSeen}</span>
          </label>
        ) : null}
        <MessageLine message={error ? { kind: "error", text: error } : null} />
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            className={tapClass}
            disabled={pending}
            onClick={async () => {
              if (mustSee && !seen) return setError(copy.errors.uncovered);
              setError(null);
              setError(
                await onStep(
                  "agree",
                  { coverPersonId: known ? cover : null, uncoveredSeen: mustSee && seen },
                  copy.agreedDone,
                ),
              );
            }}
          >
            {pending ? copy.saving : copy.agree}
          </Button>
          <Button type="button" className={tapClass} disabled={pending} variant="outline" onClick={onRefuse}>
            {copy.refuse}
          </Button>
        </div>
      </div>
    </PageSection>
  );
}

/** HR: the balance, the number of days to take, and yes or no. */
export function HrAnswer({ request, locale, pending, onStep, onRefuse }: Props) {
  const copy = companyLeaveCopy[locale];
  const counted = request.countedDays ?? request.days;
  const [days, setDays] = useState(String(counted));
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { balance } = request;
  const year = Number(request.firstDay.slice(0, 4));
  const missing = balance?.hasAmount === true && balance.left === null;
  const wanted = /^\d{1,3}$/.test(days.trim()) ? Number(days) : null;
  const differs = wanted !== counted;

  async function confirm() {
    if (wanted === null || wanted < 1) return setError(copy.needNumber);
    if (differs && !note.trim()) return setError(copy.needNote);
    setError(null);
    setError(await onStep("confirm", { days: wanted, note: differs ? note.trim() : null }, copy.confirmedDone));
  }

  return (
    <PageSection title={copy.confirmTitle}>
      <div className="grid gap-4">
        <div className="grid gap-1 text-sm">
          <p>
            <bdi>
              {balance?.left != null
                ? fill(copy.balanceNow, {
                    person: personName(request.person, locale),
                    left: leaveDays(balance.left, locale),
                    year: yearText(year, locale),
                  })
                : missing
                  ? fill(copy.balanceMissing, { year: yearText(year, locale) })
                  : copy.balanceNone}
            </bdi>
          </p>
          <p className="text-muted-foreground">{fill(copy.confirmHint, { days: leaveDays(counted, locale) })}</p>
        </div>
        {missing ? (
          <Link
            className={buttonVariants({ className: `${tapClass} w-fit` })}
            href={leavePersonPage(request.person.id, year)}
            prefetch={false}
          >
            {copy.enterDays}
          </Link>
        ) : (
          <div className="grid max-w-md gap-4">
            <FormField label={copy.daysToTake}>
              <input
                className={fieldClass}
                dir="ltr"
                disabled={pending}
                inputMode="numeric"
                min={1}
                type="number"
                value={days}
                onChange={(event) => setDays(event.target.value)}
              />
            </FormField>
            {differs ? (
              <FormField hint={copy.noteHint} label={copy.note}>
                <textarea
                  className={fieldClass}
                  disabled={pending}
                  maxLength={500}
                  rows={2}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                />
              </FormField>
            ) : null}
          </div>
        )}
        <MessageLine message={error ? { kind: "error", text: error } : null} />
        <div className="flex flex-wrap gap-2">
          {missing ? null : (
            <Button type="button" className={tapClass} disabled={pending} onClick={confirm}>
              {pending ? copy.saving : copy.confirm}
            </Button>
          )}
          <Button type="button" className={tapClass} disabled={pending} variant="outline" onClick={onRefuse}>
            {copy.refuse}
          </Button>
        </div>
      </div>
    </PageSection>
  );
}
