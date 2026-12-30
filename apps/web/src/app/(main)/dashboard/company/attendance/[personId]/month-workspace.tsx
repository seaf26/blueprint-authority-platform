"use client";

import { useState } from "react";

import Link from "next/link";

import { PageSection } from "@/components/app/page-frame";
import { Button, buttonVariants } from "@/components/ui/button";
import type { AttendanceMonth, Mark } from "@/lib/company/attendance";
import { shiftMonth } from "@/lib/company/attendance-marks.mjs";
import { dayText, sendPeople } from "@/lib/company/people";
import {
  amountText,
  attendanceError,
  companyAttendanceCopy,
  fill,
  joinFacts,
} from "@/lib/i18n/company-attendance-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";

import { FormDialog, FormField, fieldClass, type Message, MessageLine, tapClass } from "../../people/form-parts";
import { MarkBadge, MarkStory, MarkTimes } from "../mark-parts";

export function MonthWorkspace({
  initial,
  locale,
}: {
  readonly initial: AttendanceMonth;
  readonly locale: DashboardLocale;
}) {
  const copy = companyAttendanceCopy[locale];
  const [data, setData] = useState(initial);
  const [explaining, setExplaining] = useState<Mark | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const page = (by: number) => `/dashboard/company/attendance/${data.person.id}?month=${shiftMonth(data.month, by)}`;
  const monthName = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${data.month}-01T00:00:00Z`));
  const weekday = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { weekday: "long", timeZone: "UTC" });
  const total = (status: Mark["status"]) => data.days.filter(({ mark }) => mark.status === status).length;
  const sums = [
    ...(total("present") ? [amountText(copy.daysPresent, total("present"), locale)] : []),
    ...(total("absent") ? [amountText(copy.daysAbsent, total("absent"), locale)] : []),
    ...(total("leave") ? [amountText(copy.daysLeave, total("leave"), locale)] : []),
  ];

  return (
    <>
      <nav aria-label={copy.monthTitle} className="flex flex-wrap items-center gap-2">
        <Link className={buttonVariants({ variant: "outline", className: tapClass })} href={page(-1)} prefetch={false}>
          {copy.previousMonth}
        </Link>
        {data.month < data.today.slice(0, 7) ? (
          <Link className={buttonVariants({ variant: "outline", className: tapClass })} href={page(1)} prefetch={false}>
            {copy.nextMonth}
          </Link>
        ) : null}
        {data.isMe || data.canManage ? (
          <Link
            className={buttonVariants({ variant: "ghost", className: tapClass })}
            href={`/dashboard/company/people/${data.person.id}`}
            prefetch={false}
          >
            {data.isMe ? copy.openRecord : copy.openTheirRecord}
          </Link>
        ) : null}
      </nav>
      <PageSection title={monthName}>
        <div className="grid gap-4">
          <p className="text-sm">{sums.length > 0 ? joinFacts(sums, locale) : copy.monthEmpty}</p>
          {data.leave.map(({ first, last }) => (
            <p key={first} className="text-sm">
              {fill(copy.leavePeriod, { from: dayText(first, locale), to: dayText(last, locale) })}
            </p>
          ))}
          <MessageLine message={message} />
          <ul className="grid gap-3 md:grid-cols-2 empty:hidden">
            {data.days.map(({ day, place, closed, mark }) => (
              <li key={mark.id} className="grid content-start gap-2 rounded-lg border p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">
                      {joinFacts([weekday.format(new Date(`${day}T00:00:00Z`)), dayText(day, locale)], locale)}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      <bdi>{place.label === null ? copy.office : oneLanguage(place.label, locale)}</bdi>
                      {closed ? null : ` · ${copy.stillOpen}`}
                    </p>
                  </div>
                  <MarkBadge locale={locale} status={mark.status} />
                </div>
                <MarkTimes locale={locale} mark={mark} />
                <MarkStory locale={locale} mark={mark} />
                {mark.status === "absent" && (data.canManage || (data.isMe && !mark.reasonGiven)) ? (
                  <Button
                    type="button"
                    className={`${tapClass} w-fit`}
                    variant={mark.reasonGiven ? "outline" : "default"}
                    onClick={() => {
                      setMessage(null);
                      setExplaining(mark);
                    }}
                  >
                    {mark.reasonGiven ? copy.changeReason : data.isMe ? copy.giveReason : copy.addReason}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
          {data.isMe && !data.canManage && data.days.length > 0 ? (
            <p className="text-muted-foreground text-sm">{copy.wrong}</p>
          ) : null}
        </div>
      </PageSection>
      {explaining ? (
        <ReasonDialog
          isMe={data.isMe}
          locale={locale}
          mark={explaining}
          onClose={() => setExplaining(null)}
          onSaved={(next) => {
            setData(next);
            setExplaining(null);
            setMessage({ kind: "ok", text: copy.reasonSaved });
          }}
        />
      ) : null}
    </>
  );
}

function ReasonDialog({
  mark,
  isMe,
  locale,
  onClose,
  onSaved,
}: {
  readonly mark: Mark;
  readonly isMe: boolean;
  readonly locale: DashboardLocale;
  readonly onClose: () => void;
  readonly onSaved: (next: AttendanceMonth) => void;
}) {
  const copy = companyAttendanceCopy[locale];
  const [reason, setReason] = useState(mark.reason ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function save() {
    if (!reason.trim()) return setError(copy.needReason);
    setPending(true);
    setError(null);
    const result = await sendPeople<AttendanceMonth>(`/api/company/attendance/marks/${mark.id}/reason`, "POST", {
      reason: reason.trim(),
      recordVersion: mark.recordVersion,
    });
    setPending(false);
    if (result.ok) onSaved(result.data);
    else setError(attendanceError(copy, result.status, result.code));
  }

  return (
    <FormDialog
      open
      copy={copy}
      error={error}
      hint={isMe ? copy.reasonHint : copy.correctReasonHint}
      locale={locale}
      pending={pending}
      title={isMe ? copy.reasonLabel : copy.reasonLabelHr}
      onClose={onClose}
      onSubmit={save}
    >
      <FormField wide label={copy.reason}>
        <textarea
          className={fieldClass}
          maxLength={500}
          rows={3}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </FormField>
    </FormDialog>
  );
}
