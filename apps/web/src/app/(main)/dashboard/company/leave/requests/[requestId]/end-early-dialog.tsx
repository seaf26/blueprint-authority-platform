"use client";

import { useState } from "react";

import { shiftDay } from "@/lib/company/attendance-marks.mjs";
import type { LeaveRequest } from "@/lib/company/leave";
import { countLeaveDays } from "@/lib/company/leave-days.mjs";
import { companyLeaveCopy } from "@/lib/i18n/company-leave-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { FormDialog, FormField, fieldClass } from "../../../people/form-parts";

/** Somebody came back before the last day: a new last day, how many days that is, and why. */
export function EndEarlyDialog({
  request,
  locale,
  onClose,
  onSend,
}: {
  readonly request: LeaveRequest;
  readonly locale: DashboardLocale;
  readonly onClose: () => void;
  readonly onSend: (body: Record<string, unknown>) => Promise<string | null>;
}) {
  const copy = companyLeaveCopy[locale];
  const uncounted = request.balance?.uncountedWeekdays ?? [];
  const count = (day: string) =>
    String(Math.min(request.days, Math.max(1, countLeaveDays(request.firstDay, day, uncounted))));
  const latest = shiftDay(request.lastDay, -1);
  const yesterday = shiftDay(request.today, -1);
  const start = yesterday >= request.firstDay && yesterday <= latest ? yesterday : latest;
  const [lastDay, setLastDay] = useState(start);
  const [days, setDays] = useState(count(start));
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function send() {
    if (!lastDay || lastDay < request.firstDay || lastDay > latest) return setError(copy.needDates);
    if (!/^\d{1,3}$/.test(days.trim()) || Number(days) < 1 || Number(days) > request.days)
      return setError(copy.needNumber);
    if (!reason.trim()) return setError(copy.needReason);
    setPending(true);
    setError(null);
    const problem = await onSend({ lastDay, days: Number(days), reason: reason.trim() });
    setPending(false);
    setError(problem);
  }

  return (
    <FormDialog
      open
      copy={{ save: copy.save, saving: copy.saving, cancel: copy.close }}
      error={error}
      hint={copy.endEarlyHint}
      locale={locale}
      pending={pending}
      title={copy.endEarlyTitle}
      onClose={onClose}
      onSubmit={send}
    >
      <FormField label={copy.newLastDay}>
        <input
          className={fieldClass}
          max={latest}
          min={request.firstDay}
          type="date"
          value={lastDay}
          onChange={(event) => {
            setLastDay(event.target.value);
            if (event.target.value) setDays(count(event.target.value));
          }}
        />
      </FormField>
      <FormField label={copy.daysToTake}>
        <input
          className={fieldClass}
          dir="ltr"
          inputMode="numeric"
          max={request.days}
          min={1}
          type="number"
          value={days}
          onChange={(event) => setDays(event.target.value)}
        />
      </FormField>
      <FormField wide label={copy.why}>
        <textarea
          className={fieldClass}
          maxLength={500}
          rows={2}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </FormField>
    </FormDialog>
  );
}
