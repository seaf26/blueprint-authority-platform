"use client";

import { useState } from "react";

import { LEAVE_API, type LeavePerson, nameOf } from "@/lib/company/leave";
import { readDays } from "@/lib/company/leave-days.mjs";
import { sendPeople } from "@/lib/company/people";
import { fill } from "@/lib/i18n/company-attendance-copy";
import { companyLeaveCopy, leaveError } from "@/lib/i18n/company-leave-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { FormDialog, FormField, fieldClass } from "../../../people/form-parts";

/** The days a person starts the year with, or days added and taken off. No number is filled in beforehand. */
export function DaysDialog({
  data,
  typeId,
  kind,
  locale,
  onClose,
  onSaved,
}: {
  readonly data: LeavePerson;
  readonly typeId: string;
  readonly kind: "set" | "add";
  readonly locale: DashboardLocale;
  readonly onClose: () => void;
  readonly onSaved: (next: LeavePerson) => void;
}) {
  const copy = companyLeaveCopy[locale];
  const [days, setDays] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const type = data.types.find((entry) => entry.typeId === typeId);
  if (!type) return null;

  async function save() {
    const value = readDays(days);
    if (value === null || (kind === "set" ? value < 0 : value === 0)) return setError(copy.badDays);
    if (!reason.trim()) return setError(copy.needReason);
    setPending(true);
    setError(null);
    const result = await sendPeople<LeavePerson>(`${LEAVE_API}/people/${data.person.id}/days`, "POST", {
      change: { typeId, year: data.year, kind, days: value, reason: reason.trim(), lines: type?.lines.length ?? 0 },
    });
    setPending(false);
    if (result.ok) return onSaved(result.data);
    setError(leaveError(copy, result.status, result.code));
  }

  return (
    <FormDialog
      open
      copy={copy}
      error={error}
      hint={kind === "set" ? copy.setHint : copy.addHint}
      locale={locale}
      pending={pending}
      title={fill(kind === "set" ? copy.setTitle : copy.addTitle, { type: nameOf(type, locale) })}
      onClose={onClose}
      onSubmit={save}
    >
      <FormField hint={copy.halfDays} label={copy.numberOfDays}>
        <input
          autoComplete="off"
          className={fieldClass}
          dir="ltr"
          maxLength={6}
          value={days}
          onChange={(event) => setDays(event.target.value)}
        />
      </FormField>
      <FormField wide hint={copy.daysReasonHint} label={copy.daysReason}>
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
