"use client";

import { useState } from "react";

import { type AttendanceDay, type AttendancePerson, dayUrl } from "@/lib/company/attendance";
import { isComplete, type MarkStatus } from "@/lib/company/attendance-marks.mjs";
import { personName, sendPeople } from "@/lib/company/people";
import { attendanceError, companyAttendanceCopy } from "@/lib/i18n/company-attendance-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { FormDialog, FormField, fieldClass } from "../people/form-parts";
import { MARK_STATUSES } from "./mark-parts";

/** The HR Officer changes one person's closed day. A reason is always asked. */
export function CorrectDialog({
  data,
  person,
  locale,
  onClose,
  onSaved,
  onStale,
}: {
  readonly data: AttendanceDay;
  readonly person: AttendancePerson;
  readonly locale: DashboardLocale;
  readonly onClose: () => void;
  readonly onSaved: (next: AttendanceDay) => void;
  /** Someone else changed it first: the page has to be read again. */
  readonly onStale: (text: string) => void;
}) {
  const copy = companyAttendanceCopy[locale];
  const [status, setStatus] = useState<MarkStatus>(person.mark?.status ?? "present");
  const [cameAt, setCameAt] = useState(person.mark?.cameAt ?? "");
  const [leftAt, setLeftAt] = useState(person.mark?.leftAt ?? "");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function save() {
    const present = status === "present";
    const mark = { status, cameAt: present ? cameAt || null : null, leftAt: present ? leftAt || null : null };
    if (!isComplete(mark)) return setError(copy.fillTime);
    if (!reason.trim()) return setError(copy.needReason);
    setPending(true);
    setError(null);
    const result = await sendPeople<AttendanceDay>(
      `${dayUrl(data.place.id, data.day)}/people/${person.id}/correct`,
      "POST",
      { correction: { ...mark, reason: reason.trim() }, recordVersion: person.mark?.recordVersion ?? 0 },
    );
    setPending(false);
    if (result.ok) return onSaved(result.data);
    const text = attendanceError(copy, result.status, result.code);
    if (result.status === 409) return onStale(text);
    setError(text);
  }

  return (
    <FormDialog
      open
      copy={copy}
      error={error}
      hint={copy.correctHint}
      locale={locale}
      pending={pending}
      title={`${copy.correctTitle}: ${personName(person, locale)}`}
      onClose={onClose}
      onSubmit={save}
    >
      <FormField wide label={copy.status}>
        <select className={fieldClass} value={status} onChange={(event) => setStatus(event.target.value as MarkStatus)}>
          {MARK_STATUSES.map((value) => (
            <option key={value} value={value}>
              {copy[value]}
            </option>
          ))}
        </select>
      </FormField>
      {status === "present" ? (
        <>
          <FormField label={copy.cameAt}>
            <input
              className={fieldClass}
              type="time"
              value={cameAt}
              onChange={(event) => setCameAt(event.target.value)}
            />
          </FormField>
          <FormField label={copy.leftAt}>
            <input
              className={fieldClass}
              type="time"
              value={leftAt}
              onChange={(event) => setLeftAt(event.target.value)}
            />
          </FormField>
        </>
      ) : null}
      <FormField wide hint={copy.correctReasonHint} label={copy.correctReason}>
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
