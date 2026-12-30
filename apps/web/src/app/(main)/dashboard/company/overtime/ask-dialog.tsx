"use client";

import { useState } from "react";

import { OVERTIME_API, OVERTIME_KINDS, type OvertimeAsked, type OvertimeKind } from "@/lib/company/overtime";
import { endsNextDay, overtimeMinutes } from "@/lib/company/overtime-hours.mjs";
import { type PersonName, personJob, personName, sendPeople } from "@/lib/company/people";
import { fill, joinFacts } from "@/lib/i18n/company-attendance-copy";
import { companyOvertimeCopy, overtimeError, timeText } from "@/lib/i18n/company-overtime-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { FormDialog, FormField, fieldClass } from "../people/form-parts";

/** Asking for oneself (`personId`), or a manager arranging it for their people. The server checks and decides. */
export function AskDialog({
  personId,
  team,
  today,
  firstDay,
  lastDay,
  locale,
  onClose,
  onSent,
}: {
  readonly personId: string | null;
  readonly team: readonly PersonName[];
  readonly today: string;
  readonly firstDay: string;
  readonly lastDay: string;
  readonly locale: DashboardLocale;
  readonly onClose: () => void;
  readonly onSent: (result: OvertimeAsked) => void;
}) {
  const copy = companyOvertimeCopy[locale];
  const [people, setPeople] = useState<string[]>(!personId && team.length === 1 ? [team[0].id] : []);
  const [day, setDay] = useState(today);
  const [kind, setKind] = useState<OvertimeKind | "">("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [reason, setReason] = useState("");
  const [mustSee, setMustSee] = useState(false);
  const [seen, setSeen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const minutes = overtimeMinutes(from, to);

  async function send() {
    const personIds = personId ? [personId] : people;
    if (personIds.length === 0) return setError(copy.needPeople);
    if (!day) return setError(copy.needDay);
    if (!kind) return setError(copy.needKind);
    if (minutes === 0) return setError(copy.needTimes);
    if (!reason.trim()) return setError(copy.needReason);
    setPending(true);
    setError(null);
    const result = await sendPeople<OvertimeAsked>(`${OVERTIME_API}/requests`, "POST", {
      request: { personIds, day, kind, from, to, reason: reason.trim(), limitSeen: mustSee && seen },
    });
    setPending(false);
    if (result.ok) return onSent(result.data);
    if (result.code === "LIMIT_NOT_SEEN") setMustSee(true);
    setError(overtimeError(copy, result.status, result.code));
  }

  return (
    <FormDialog
      open
      copy={{ save: personId ? copy.send : copy.arrangeSave, saving: copy.saving, cancel: copy.cancel }}
      error={error}
      hint={personId ? copy.askHint : copy.arrangeHint}
      locale={locale}
      pending={pending}
      title={personId ? copy.askTitle : copy.arrangeTitle}
      onClose={onClose}
      onSubmit={send}
    >
      {personId ? null : (
        <fieldset className="grid min-w-0 gap-1 text-sm sm:col-span-2">
          <legend className="font-medium">{copy.who}</legend>
          <div className="max-h-56 overflow-y-auto rounded-md border px-3">
            {team.map((person) => (
              <label key={person.id} className="flex min-h-11 items-center gap-3">
                <input
                  checked={people.includes(person.id)}
                  className="size-5 shrink-0"
                  type="checkbox"
                  onChange={(event) =>
                    setPeople((current) =>
                      event.target.checked ? [...current, person.id] : current.filter((id) => id !== person.id),
                    )
                  }
                />
                <span className="min-w-0 break-words">
                  <bdi>
                    {joinFacts([personName(person, locale), personJob(person, locale)].filter(Boolean), locale)}
                  </bdi>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <FormField label={copy.day}>
        <input
          className={fieldClass}
          max={lastDay}
          min={firstDay}
          type="date"
          value={day}
          onChange={(event) => setDay(event.target.value)}
        />
      </FormField>
      <FormField label={copy.kind}>
        <select
          className={fieldClass}
          value={kind}
          onChange={(event) => setKind(event.target.value as OvertimeKind | "")}
        >
          <option value="">{copy.choose}</option>
          {OVERTIME_KINDS.map((entry) => (
            <option key={entry} value={entry}>
              {copy.kinds[entry]}
            </option>
          ))}
        </select>
      </FormField>
      <FormField label={copy.from}>
        <input className={fieldClass} type="time" value={from} onChange={(event) => setFrom(event.target.value)} />
      </FormField>
      <FormField label={endsNextDay(from, to) ? copy.toNextDay : copy.to}>
        <input className={fieldClass} type="time" value={to} onChange={(event) => setTo(event.target.value)} />
      </FormField>
      {minutes > 0 ? (
        <p className="bg-muted/40 rounded-md p-3 text-sm sm:col-span-2" role="status">
          {fill(copy.thisIs, { time: timeText(minutes, locale) })}
        </p>
      ) : null}
      <FormField wide label={copy.reason}>
        <textarea
          className={fieldClass}
          maxLength={500}
          rows={2}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </FormField>
      {mustSee ? (
        <label className="flex min-h-11 items-center gap-3 text-sm sm:col-span-2">
          <input
            checked={seen}
            className="size-5 shrink-0"
            type="checkbox"
            onChange={(event) => setSeen(event.target.checked)}
          />
          <span>{copy.seen}</span>
        </label>
      ) : null}
    </FormDialog>
  );
}
