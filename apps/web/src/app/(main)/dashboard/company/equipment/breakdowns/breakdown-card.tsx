"use client";

import { Camera, TriangleAlert } from "lucide-react";

import { StatusBadge, type StatusKey } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { dayText, fillText } from "@/lib/company/equipment";
import {
  type Breakdown,
  type BreakdownStep,
  breakdownCopy,
  type CareFile,
  durationText,
  type WorkAtRisk,
} from "@/lib/company/equipment-care";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";

import type { BreakdownForm } from "./breakdown-dialog";

const BADGE: Record<Breakdown["state"], StatusKey> = { open: "at-risk", fixed: "approved", "off-list": "pending" };
const when = (value: string, locale: DashboardLocale) => formatProjectDateTime(value, locale, "Africa/Cairo");

export const breakdownMachine = (breakdown: Pick<Breakdown, "machineName" | "machineCode">) =>
  `${breakdown.machineName} ${breakdown.machineCode}`;

/** One stopped machine: since when, what is being done, the work it holds up and everything that happened. */
export function BreakdownCard({
  locale,
  breakdown,
  showProject = true,
  onForm,
}: {
  locale: DashboardLocale;
  breakdown: Breakdown;
  /** Left out where the page is about one site already. */
  showProject?: boolean;
  onForm?: (form: BreakdownForm) => void;
}) {
  const copy = breakdownCopy[locale];
  const open = breakdown.state === "open";
  const machine = breakdownMachine(breakdown);
  const time = durationText(breakdown.minutesLost, locale);
  const canEdit = breakdown.canEdit && open && onForm !== undefined;
  let owned: string | null = null;
  if (breakdown.rented) {
    owned = breakdown.rentedFrom ? fillText(copy.rentedFrom, { company: breakdown.rentedFrom }) : copy.rented;
  }
  return (
    <article className="bg-card scroll-mt-16 rounded-lg border text-sm" id={`breakdown-${breakdown.id}`}>
      <div className="space-y-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-semibold" dir="auto">
              {breakdown.machineName} <span className="text-muted-foreground font-normal">{breakdown.machineCode}</span>
            </h3>
            {showProject && breakdown.project ? <p dir="auto">{breakdown.project}</p> : null}
            {owned ? <p className="text-muted-foreground">{owned}</p> : null}
          </div>
          <StatusBadge status={BADGE[breakdown.state]} locale={locale}>
            {copy.state[breakdown.state]}
          </StatusBadge>
        </div>
        <div>
          <p className="text-lg font-semibold">{fillText(open ? copy.lostSoFar : copy.lost, { time })}</p>
          <p className="text-muted-foreground">
            {fillText(copy.stopped, { when: when(breakdown.stoppedAt, locale), name: breakdown.reportedBy })}
          </p>
          {breakdown.state === "fixed" && breakdown.closedAt ? (
            <p className="text-muted-foreground">
              {fillText(copy.fixedOn, { when: when(breakdown.closedAt, locale) })}
            </p>
          ) : null}
        </div>
        {open ? (
          <div>
            <p className="font-medium">{copy.choiceNow[breakdown.choice ?? "none"]}</p>
            {breakdown.partNote ? <p>{fillText(copy.part, { part: breakdown.partNote })}</p> : null}
          </div>
        ) : null}
        {breakdown.atRisk.length > 0 ? (
          <section className="bg-warning-bg text-warning space-y-2 rounded-md p-3">
            <h4 className="flex gap-2 font-semibold">
              <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
              {copy.atRisk}
            </h4>
            <ul className="space-y-3">
              {breakdown.atRisk.map((work) => (
                <AtRisk
                  key={work.bookingId}
                  locale={locale}
                  work={work}
                  onGive={canEdit ? () => onForm({ kind: "replace", breakdown, work }) : undefined}
                />
              ))}
            </ul>
          </section>
        ) : null}
        {canEdit ? (
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant={breakdown.choice ? "outline" : "default"}
              onClick={() => onForm({ kind: "plan", breakdown })}
            >
              {breakdown.choice ? copy.change : copy.decide}
            </Button>
            <Button
              size="sm"
              variant={breakdown.choice ? "default" : "outline"}
              onClick={() => onForm({ kind: "fix", breakdown })}
            >
              {copy.fix}
            </Button>
          </div>
        ) : null}
      </div>
      <section className="space-y-3 border-t p-4" aria-label={`${copy.history}, ${machine}`}>
        <h4 className="font-semibold">{copy.history}</h4>
        <ol className="space-y-3">
          {breakdown.steps.map((step) => (
            <Step key={`${step.kind}-${step.at}-${step.detail}`} locale={locale} machine={machine} step={step} />
          ))}
        </ol>
      </section>
    </article>
  );
}

function AtRisk({ locale, work, onGive }: { locale: DashboardLocale; work: WorkAtRisk; onGive?: () => void }) {
  const copy = breakdownCopy[locale];
  return (
    <li className="space-y-1">
      <p>
        {fillText(copy.atRiskLine, {
          project: work.project,
          from: dayText(work.fromOn, locale),
          until: dayText(work.untilOn, locale),
        })}
      </p>
      <p dir="auto">{work.purpose ?? work.wanted}</p>
      {onGive ? (
        <Button size="sm" variant="outline" className="text-foreground" onClick={onGive}>
          {copy.giveOther}
        </Button>
      ) : null}
    </li>
  );
}

function Step({ locale, machine, step }: { locale: DashboardLocale; machine: string; step: BreakdownStep }) {
  const copy = breakdownCopy[locale];
  const detail = step.kind === "time" && step.detail ? when(step.detail, locale) : (step.detail ?? "");
  return (
    <li className="space-y-1">
      <p>
        {fillText(copy.line[step.kind], { name: step.by, detail })}
        <span className="text-muted-foreground"> · {when(step.at, locale)}</span>
      </p>
      {step.note ? <p dir="auto">{step.note}</p> : null}
      {step.kind === "repair" && step.detail ? <p>{fillText(copy.part, { part: step.detail })}</p> : null}
      {step.savedOnPhoneAt ? (
        <p className="text-muted-foreground">
          {fillText(copy.savedOnPhone, { when: when(step.savedOnPhoneAt, locale) })}
        </p>
      ) : null}
      <CareFiles locale={locale} machine={machine} files={step.files} />
    </li>
  );
}

/** Photos open in their own tab; voice notes play where they are. */
function CareFiles({
  locale,
  machine,
  files,
}: {
  locale: DashboardLocale;
  machine: string;
  files: readonly CareFile[];
}) {
  const copy = breakdownCopy[locale];
  return files.map((file) =>
    file.kind === "photo" ? (
      <a
        key={file.id}
        className="inline-flex min-h-8 items-center gap-1 underline underline-offset-4"
        href={`/api/company/equipment-files/${file.id}/content`}
        target="_blank"
        rel="noopener"
        aria-label={fillText(copy.photoOf, { machine })}
      >
        <Camera aria-hidden className="size-3.5" />
        {copy.photo}
      </a>
    ) : (
      // biome-ignore lint/a11y/useMediaCaption: a voice note has no caption track.
      <audio
        key={file.id}
        controls
        preload="none"
        className="h-10 w-full max-w-sm"
        src={`/api/company/equipment-files/${file.id}/content`}
        aria-label={fillText(copy.voiceOf, { machine })}
      />
    ),
  );
}
