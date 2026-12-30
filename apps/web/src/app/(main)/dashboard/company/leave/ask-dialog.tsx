"use client";

import { useState } from "react";

import {
  LEAVE_API,
  type LeaveRequest,
  type LeaveYear,
  nameOf,
  requestUrl,
  weekdayNames,
  yearText,
} from "@/lib/company/leave";
import { countLeaveDays, leftAfter } from "@/lib/company/leave-days.mjs";
import {
  PAPER_FILE_MAX,
  PAPER_FILE_TYPES,
  type PersonName,
  personJob,
  personName,
  sendPeople,
} from "@/lib/company/people";
import { fill, joinFacts } from "@/lib/i18n/company-attendance-copy";
import { companyLeaveCopy, leaveDays, leaveError } from "@/lib/i18n/company-leave-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { FormDialog, FormField, fieldClass } from "../people/form-parts";

/** Adds the paper of a request. The server reads the file again and refuses what is not a PDF or a picture. */
export async function sendPaper(request: { id: string; recordVersion: number }, file: File) {
  const body = new FormData();
  body.set("file", file);
  body.set("record_version", String(request.recordVersion));
  return sendPeople<LeaveRequest>(`${requestUrl(request.id)}/paper`, "POST", body);
}

export const isPaperFile = (file: File) => PAPER_FILE_TYPES.includes(file.type) && file.size <= PAPER_FILE_MAX;

/** Asking for leave: the person, or HR for somebody (`forName`). The server counts the days again and decides. */
export function AskDialog({
  personId,
  forName,
  years,
  colleagues,
  earliest,
  locale,
  onClose,
  onSent,
}: {
  readonly personId: string;
  readonly forName: string | null;
  readonly years: readonly LeaveYear[];
  readonly colleagues: readonly PersonName[];
  /** The oldest day that can be asked for; null when HR enters it. */
  readonly earliest: string | null;
  readonly locale: DashboardLocale;
  readonly onClose: () => void;
  readonly onSent: (request: LeaveRequest, paperMissing: boolean) => void;
}) {
  const copy = companyLeaveCopy[locale];
  const [typeId, setTypeId] = useState("");
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [reason, setReason] = useState("");
  const [cover, setCover] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  // The days left belong to the year of the first day.
  const year = years.find((entry) => String(entry.year) === first.slice(0, 4)) ?? years[0];
  const offered = (year?.types ?? []).filter((type) => type.isOffered);
  const type = offered.find((entry) => entry.typeId === typeId);
  const days = type ? countLeaveDays(first, last, type.uncountedWeekdays) : 0;
  const twoYears = Boolean(first && last) && first.slice(0, 4) !== last.slice(0, 4);
  const left = type && days > 0 ? leftAfter(type, days) : null;
  const names = weekdayNames(locale);
  const lastYear = years[years.length - 1]?.year;

  async function send() {
    if (!type) return setError(copy.needType);
    if (!first || !last || last < first) return setError(copy.needDates);
    if (twoYears) return setError(copy.errors.twoYears);
    if (file && !isPaperFile(file)) return setError(copy.errors.badFile);
    setPending(true);
    setError(null);
    const result = await sendPeople<LeaveRequest>(`${LEAVE_API}/requests`, "POST", {
      request: {
        personId,
        typeId: type.typeId,
        firstDay: first,
        lastDay: last,
        reason: reason.trim() || null,
        coverPersonId: cover || null,
      },
    });
    if (!result.ok) {
      setPending(false);
      return setError(leaveError(copy, result.status, result.code));
    }
    const paper = file ? await sendPaper(result.data, file) : null;
    setPending(false);
    onSent(paper?.ok ? paper.data : result.data, paper !== null && !paper.ok);
  }

  return (
    <FormDialog
      open
      copy={{ save: copy.send, saving: copy.saving, cancel: copy.cancel }}
      error={error}
      hint={forName ? copy.askForHint : undefined}
      locale={locale}
      pending={pending}
      title={forName ? fill(copy.askFor, { person: forName }) : copy.askTitle}
      onClose={onClose}
      onSubmit={send}
    >
      <FormField wide label={copy.type}>
        <select className={fieldClass} value={type ? typeId : ""} onChange={(event) => setTypeId(event.target.value)}>
          <option value="">{copy.chooseType}</option>
          {offered.map((entry) => (
            <option key={entry.typeId} value={entry.typeId}>
              {nameOf(entry, locale)}
            </option>
          ))}
        </select>
      </FormField>
      <FormField label={copy.firstDay}>
        <input
          className={fieldClass}
          max={lastYear ? `${lastYear}-12-31` : undefined}
          min={earliest ?? (year ? `${year.year}-01-01` : undefined)}
          type="date"
          value={first}
          onChange={(event) => {
            setFirst(event.target.value);
            if (!last || last < event.target.value) setLast(event.target.value);
          }}
        />
      </FormField>
      <FormField label={copy.lastDay}>
        <input
          className={fieldClass}
          max={first ? `${first.slice(0, 4)}-12-31` : undefined}
          min={first || undefined}
          type="date"
          value={last}
          onChange={(event) => setLast(event.target.value)}
        />
      </FormField>
      {type && first && last ? (
        <div className="bg-muted/40 grid gap-1 rounded-md p-3 text-sm sm:col-span-2" role="status">
          {twoYears ? (
            <p>{copy.errors.twoYears}</p>
          ) : (
            <>
              <p className="font-medium">
                {fill(copy.thisTakes, { days: leaveDays(days, locale) })}{" "}
                {left !== null && left >= 0 ? fill(copy.thenLeft, { count: leaveDays(left, locale) }) : null}
              </p>
              {left !== null && left < 0 ? (
                <p className="text-destructive">
                  {fill(copy.onlyLeft, { count: leaveDays(Math.max(0, left + days), locale) })}
                </p>
              ) : null}
              {type.hasAmount && type.left === null ? (
                <p>
                  {yearText(year.year, locale)}: {copy.notEntered}
                </p>
              ) : null}
              {type.uncountedWeekdays.length > 0 ? (
                <p className="text-muted-foreground">
                  {fill(copy.uncounted, {
                    days: joinFacts(
                      type.uncountedWeekdays.map((day) => names[day]),
                      locale,
                    ),
                  })}
                </p>
              ) : null}
            </>
          )}
        </div>
      ) : null}
      <FormField
        wide
        hint={forName ? copy.reasonHintHr : copy.reasonHint}
        label={fill(copy.optional, { label: copy.reason })}
      >
        <textarea
          className={fieldClass}
          maxLength={500}
          rows={2}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </FormField>
      <FormField
        wide
        hint={type?.asksPaper ? copy.paperAsked : forName ? copy.paperHintHr : copy.paperHint}
        label={fill(copy.optional, { label: copy.paper })}
      >
        <input
          accept={PAPER_FILE_TYPES.join(",")}
          className={fieldClass}
          type="file"
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
      </FormField>
      <FormField
        wide
        hint={copy.coverHint}
        label={fill(copy.optional, { label: forName ? copy.whoCovers : copy.cover })}
      >
        <CoverSelect
          colleagues={colleagues.filter(({ id }) => id !== personId)}
          locale={locale}
          value={cover}
          onChange={setCover}
        />
      </FormField>
    </FormDialog>
  );
}

export function CoverSelect({
  colleagues,
  value,
  locale,
  disabled,
  onChange,
}: {
  readonly colleagues: readonly PersonName[];
  readonly value: string;
  readonly locale: DashboardLocale;
  readonly disabled?: boolean;
  readonly onChange: (id: string) => void;
}) {
  return (
    <select className={fieldClass} disabled={disabled} value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">{companyLeaveCopy[locale].coverNobody}</option>
      {colleagues.map((person) => (
        <option key={person.id} value={person.id}>
          {joinFacts([personName(person, locale), personJob(person, locale)].filter(Boolean), locale)}
        </option>
      ))}
    </select>
  );
}
