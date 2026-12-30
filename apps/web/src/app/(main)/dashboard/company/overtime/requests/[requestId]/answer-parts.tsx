"use client";

import { useState } from "react";

import { PageSection } from "@/components/app/page-frame";
import { Button } from "@/components/ui/button";
import type { OvertimeRequest } from "@/lib/company/overtime";
import { endsNextDay, limitLines, overtimeMinutes } from "@/lib/company/overtime-hours.mjs";
import { fill } from "@/lib/i18n/company-attendance-copy";
import { companyOvertimeCopy, timeText } from "@/lib/i18n/company-overtime-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { FormField, fieldClass, MessageLine, tapClass } from "../../../people/form-parts";
import { LimitList } from "../../overtime-parts";

type Props = {
  readonly request: OvertimeRequest;
  readonly locale: DashboardLocale;
  readonly pending: boolean;
  /** Sends one step; a problem is shown next to the buttons. */
  readonly onStep: (action: string, body: Record<string, unknown>, done: string) => Promise<string | null>;
  readonly onRefuse: () => void;
};

/** The manager agrees, to all of the time or to less, or refuses. */
export function AgreeAnswer({ request, locale, pending, onStep, onRefuse }: Props) {
  const copy = companyOvertimeCopy[locale];
  const [from, setFrom] = useState(request.from);
  const [to, setTo] = useState(request.to);
  const [seen, setSeen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const minutes = overtimeMinutes(from, to);
  const passes = limitLines(request.used, minutes, request.most).some((line) => line.passes);

  async function agree() {
    if (minutes === 0) return setError(copy.needTimes);
    if (passes && request.isAhead) return setError(copy.passesAhead);
    if (passes && !seen) return setError(copy.needSeen);
    setError(await onStep("agree", { from, to, limitSeen: passes && seen }, copy.agreedDone));
  }

  return (
    <PageSection title={copy.yourAnswer}>
      <div className="grid max-w-xl gap-4">
        <p className="text-muted-foreground text-sm">{copy.agreeHint}</p>
        <div className="grid grid-cols-2 gap-3">
          <FormField label={copy.from}>
            <input
              className={fieldClass}
              disabled={pending}
              type="time"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            />
          </FormField>
          <FormField label={endsNextDay(from, to) ? copy.toNextDay : copy.to}>
            <input
              className={fieldClass}
              disabled={pending}
              type="time"
              value={to}
              onChange={(event) => setTo(event.target.value)}
            />
          </FormField>
        </div>
        {minutes > 0 ? <p className="text-sm">{fill(copy.thisIs, { time: timeText(minutes, locale) })}</p> : null}
        <LimitList locale={locale} minutes={minutes} most={request.most} used={request.used} />
        {passes ? (
          <PassWarning isAhead={request.isAhead} locale={locale} pending={pending} seen={seen} onSeen={setSeen} />
        ) : null}
        <MessageLine message={error ? { kind: "error", text: error } : null} />
        <Buttons
          accept={copy.agree}
          pending={pending}
          refuse={copy.refuse}
          onAccept={() => void agree()}
          onRefuse={onRefuse}
        />
      </div>
    </PageSection>
  );
}

/** Attendance shows more than was agreed: it counts only when the manager says so. */
export function ExtraAnswer({ request, locale, pending, onStep, onRefuse }: Props) {
  const copy = companyOvertimeCopy[locale];
  const [seen, setSeen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { counted, extra } = request.hours;
  const passes = limitLines(request.used, counted + extra, request.most).some((line) => line.passes);

  async function accept() {
    if (passes && !seen) return setError(copy.needSeen);
    setError(
      await onStep(
        "answer-extra",
        { accept: true, minutes: extra, reason: null, limitSeen: passes && seen },
        copy.acceptedDone,
      ),
    );
  }

  return (
    <PageSection title={copy.yourAnswer}>
      <div className="grid max-w-xl gap-4">
        <p className="text-sm">{fill(copy.extraQuestion, { time: timeText(extra, locale) })}</p>
        <LimitList locale={locale} minutes={counted + extra} most={request.most} used={request.used} />
        {passes ? <PassWarning isAhead={false} locale={locale} pending={pending} seen={seen} onSeen={setSeen} /> : null}
        <MessageLine message={error ? { kind: "error", text: error } : null} />
        <Buttons
          accept={copy.acceptExtra}
          pending={pending}
          refuse={copy.refuseExtra}
          onAccept={() => void accept()}
          onRefuse={onRefuse}
        />
      </div>
    </PageSection>
  );
}

function PassWarning({
  isAhead,
  seen,
  locale,
  pending,
  onSeen,
}: {
  readonly isAhead: boolean;
  readonly seen: boolean;
  readonly locale: DashboardLocale;
  readonly pending: boolean;
  readonly onSeen: (seen: boolean) => void;
}) {
  const copy = companyOvertimeCopy[locale];
  return (
    <div className="grid gap-1 text-sm">
      <p className="text-destructive">{isAhead ? copy.passesAhead : copy.passesDone}</p>
      {isAhead ? null : (
        <label className="flex min-h-11 items-center gap-3">
          <input
            checked={seen}
            className="size-5 shrink-0"
            disabled={pending}
            type="checkbox"
            onChange={(event) => onSeen(event.target.checked)}
          />
          <span>{copy.seen}</span>
        </label>
      )}
    </div>
  );
}

function Buttons({
  accept,
  refuse,
  pending,
  onAccept,
  onRefuse,
}: {
  readonly accept: string;
  readonly refuse: string;
  readonly pending: boolean;
  readonly onAccept: () => void;
  readonly onRefuse: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" className={tapClass} disabled={pending} onClick={onAccept}>
        {accept}
      </Button>
      <Button type="button" className={tapClass} disabled={pending} variant="outline" onClick={onRefuse}>
        {refuse}
      </Button>
    </div>
  );
}
