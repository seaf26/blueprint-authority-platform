"use client";

import { type ReactNode, useState } from "react";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { dayText, fillText, type Machine, sendChange } from "@/lib/company/equipment";
import type { Booking, ServiceDays } from "@/lib/company/equipment-bookings";
import {
  type Breakdown,
  type BreakdownChoice,
  breakdownCopy,
  cairoInput,
  type WorkAtRisk,
} from "@/lib/company/equipment-care";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { FormShell, MachineSelect } from "../bookings/booking-dialog";
import { Field } from "../equipment-forms";
import { breakdownMachine } from "./breakdown-card";
import { BreakdownReportForm } from "./breakdown-report-form";

export type BreakdownForm =
  | { kind: "report" }
  | { kind: "plan"; breakdown: Breakdown }
  | { kind: "fix"; breakdown: Breakdown }
  | { kind: "replace"; breakdown: Breakdown; work: WorkAtRisk };

type Props = {
  locale: DashboardLocale;
  form: BreakdownForm | null;
  today: string;
  machines: readonly Machine[];
  bookings: readonly Booking[];
  services: readonly ServiceDays[];
  onSaved: (breakdown: Breakdown) => void;
  onClose: () => void;
};

/** The one window every breakdown step opens in. */
export function BreakdownDialog(props: Props) {
  const { locale, form, onClose } = props;
  const copy = breakdownCopy[locale];
  let title = "";
  let content: ReactNode = null;
  if (form?.kind === "report") {
    title = copy.report;
    content = (
      <BreakdownReportForm
        locale={locale}
        contractId={null}
        machines={props.machines
          .filter(({ onList }) => onList)
          .map(({ id, code, name, status }) => ({ id, code, name, stopped: status === "stopped" }))}
        onSaved={props.onSaved}
      />
    );
  } else if (form) {
    const machine = breakdownMachine(form.breakdown);
    const own = { ...props, breakdown: form.breakdown };
    if (form.kind === "plan") {
      title = fillText(copy.decideTitle, { machine });
      content = <PlanForm {...own} />;
    } else if (form.kind === "fix") {
      title = fillText(copy.fixTitle, { machine });
      content = <FixForm {...own} />;
    } else {
      title = copy.replaceTitle;
      content = <ReplaceForm {...own} work={form.work} />;
    }
  }
  return (
    <Dialog open={form !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg"
        dir={locale === "ar" ? "rtl" : "ltr"}
        lang={locale}
      >
        <DialogHeader>
          <DialogTitle className="leading-snug">{title}</DialogTitle>
          <DialogDescription className={form?.kind === "replace" ? undefined : "sr-only"}>
            {form?.kind === "replace"
              ? fillText(copy.atRiskLine, {
                  project: form.work.project,
                  from: dayText(form.work.fromOn, locale),
                  until: dayText(form.work.untilOn, locale),
                })
              : copy.intro}
          </DialogDescription>
        </DialogHeader>
        {content}
      </DialogContent>
    </Dialog>
  );
}

type StepProps = Props & { breakdown: Breakdown };

function useStep({ locale, breakdown, onSaved }: StepProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async (step: "plan" | "fix" | "replace", fields: Record<string, unknown>) => {
    setBusy(true);
    setError("");
    const result = await sendChange<Breakdown>(
      `/api/company/equipment-breakdowns/${breakdown.id}/${step}`,
      "POST",
      { recordVersion: breakdown.recordVersion, ...fields },
      breakdownCopy[locale].errors,
    );
    setBusy(false);
    if (result.ok) onSaved(result.data);
    else setError(result.error);
  };
  return { busy, error, save };
}

function PlanForm(props: StepProps) {
  const { locale, breakdown, onClose } = props;
  const copy = breakdownCopy[locale];
  const stopped = cairoInput(breakdown.stoppedAt);
  const [choice, setChoice] = useState<BreakdownChoice>(
    breakdown.choice ?? (breakdown.rented ? "rental-company" : "repair"),
  );
  const [note, setNote] = useState("");
  const [part, setPart] = useState(breakdown.partNote ?? "");
  const [stoppedAt, setStoppedAt] = useState(stopped);
  const { busy, error, save } = useStep(props);
  const choices: BreakdownChoice[] = breakdown.rented ? ["rental-company", "swap", "repair"] : ["repair", "swap"];
  return (
    <FormShell
      locale={locale}
      busy={busy}
      error={error}
      label={copy.save}
      onClose={onClose}
      onSubmit={() =>
        save("plan", {
          plan: {
            choice,
            note: note.trim() || null,
            partNote: part.trim() || null,
            stoppedAt: stoppedAt === stopped ? null : stoppedAt,
          },
        })
      }
    >
      <fieldset className="space-y-2" disabled={busy}>
        <legend className="sr-only">{copy.decide}</legend>
        {choices.map((one) => (
          <label
            key={one}
            className="has-checked:border-foreground flex min-h-11 cursor-pointer items-start gap-3 rounded-md border p-3 text-sm"
          >
            <input
              type="radio"
              name="breakdown-choice"
              className="accent-primary mt-0.5 size-4 shrink-0"
              checked={choice === one}
              onChange={() => setChoice(one)}
            />
            <span>
              <span className="font-medium">{copy.choices[one]}</span>
              <span className="text-muted-foreground block">
                {fillText(copy.choiceHelp[one], { company: breakdown.rentedFrom ?? copy.choices["rental-company"] })}
              </span>
            </span>
          </label>
        ))}
      </fieldset>
      <Field label={copy.partField} hint={copy.optional}>
        <Input
          maxLength={300}
          dir="auto"
          placeholder={copy.partPlaceholder}
          value={part}
          onChange={(event) => setPart(event.target.value)}
        />
      </Field>
      <Field label={copy.planNote} hint={copy.optional}>
        <Textarea rows={2} maxLength={500} dir="auto" value={note} onChange={(event) => setNote(event.target.value)} />
      </Field>
      <Field label={copy.stoppedAtField}>
        <Input
          type="datetime-local"
          required
          value={stoppedAt}
          onChange={(event) => setStoppedAt(event.target.value.slice(0, 16))}
        />
        <span className="text-muted-foreground block">{copy.stoppedAtHelp}</span>
      </Field>
    </FormShell>
  );
}

function FixForm(props: StepProps) {
  const { locale, onClose } = props;
  const copy = breakdownCopy[locale];
  const [now] = useState(() => cairoInput(new Date().toISOString()));
  const [fixedAt, setFixedAt] = useState(now);
  const [note, setNote] = useState("");
  const { busy, error, save } = useStep(props);
  return (
    <FormShell
      locale={locale}
      busy={busy}
      error={error}
      label={copy.fixSave}
      onClose={onClose}
      onSubmit={() => save("fix", { fix: { note: note.trim() || null, fixedAt: fixedAt === now ? null : fixedAt } })}
    >
      <p className="text-sm">{copy.fixHelp}</p>
      <Field label={copy.fixNote} hint={copy.optional}>
        <Textarea rows={2} maxLength={500} dir="auto" value={note} onChange={(event) => setNote(event.target.value)} />
      </Field>
      <Field label={copy.fixedAtField}>
        <Input
          type="datetime-local"
          required
          value={fixedAt}
          onChange={(event) => setFixedAt(event.target.value.slice(0, 16))}
        />
      </Field>
    </FormShell>
  );
}

function ReplaceForm(props: StepProps & { work: WorkAtRisk }) {
  const { locale, today, machines, bookings, services, work, onClose } = props;
  const copy = breakdownCopy[locale];
  const [machineId, setMachineId] = useState("");
  const { busy, error, save } = useStep(props);
  const out = work.state !== "approved";
  return (
    <FormShell
      locale={locale}
      busy={busy}
      error={error}
      label={copy.replaceSave}
      onClose={onClose}
      onSubmit={() => save("replace", { replacement: { bookingId: work.bookingId, machineId } })}
    >
      <p className="text-sm" dir="auto">
        {work.purpose ?? work.wanted}
      </p>
      <MachineSelect
        locale={locale}
        today={today}
        machines={machines}
        bookings={bookings}
        services={services}
        from={work.fromOn < today ? today : work.fromOn}
        until={work.untilOn < today ? today : work.untilOn}
        value={machineId}
        onChange={setMachineId}
      />
      {out ? <p className="text-muted-foreground text-sm">{copy.replaceOut}</p> : null}
    </FormShell>
  );
}
