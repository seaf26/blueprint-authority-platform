"use client";

import { type ReactNode, useState } from "react";

import { FileDropInput } from "@/components/file-drop-input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { fillText, MAX_PAPER_BYTES, sendChange } from "@/lib/company/equipment";
import {
  type DoneService,
  MAX_SERVICE_PHOTOS,
  PHOTO_TYPES,
  type PlannedService,
  type ServiceMachine,
  serviceCopy,
} from "@/lib/company/equipment-care";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { Dates, FormShell } from "../bookings/booking-dialog";
import { Field } from "../equipment-forms";

export type ServiceForm = { machine: ServiceMachine } & (
  | { kind: "plan" }
  | { kind: "meter" }
  | { kind: "day"; on?: string; planned?: PlannedService }
  | { kind: "cancel"; planned: PlannedService }
  | { kind: "record"; planned?: PlannedService; done?: DoneService }
);
type Props = {
  locale: DashboardLocale;
  today: string;
  form: ServiceForm | null;
  onSaved: (machine: ServiceMachine) => void;
  onClose: () => void;
};
type FormOf<K extends ServiceForm["kind"]> = Omit<Props, "form"> & { form: Extract<ServiceForm, { kind: K }> };

/** The one window every service form opens in. */
export function ServiceDialog({ form, ...props }: Props) {
  const { locale, onClose } = props;
  const copy = serviceCopy[locale];
  const machine = form ? `${form.machine.name} ${form.machine.code}` : "";
  let title = "";
  let help: string = copy.intro;
  let content: ReactNode = null;
  if (form?.kind === "plan") {
    title = copy.planTitle;
    help = copy.everyHelp;
    content = <PlanForm {...props} form={form} />;
  } else if (form?.kind === "meter") {
    title = copy.meterTitle;
    content = <MeterForm {...props} form={form} />;
  } else if (form?.kind === "day") {
    title = form.planned ? copy.dayChangeTitle : copy.dayTitle;
    help = copy.dayHelp;
    content = <DayForm {...props} form={form} />;
  } else if (form?.kind === "cancel") {
    title = copy.cancelSure;
    help = machine;
    content = <CancelForm {...props} form={form} />;
  } else if (form?.kind === "record") {
    title = form.done ? copy.recordCorrectTitle : copy.recordTitle;
    content = <RecordForm {...props} form={form} />;
  }
  return (
    <Dialog open={form !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg"
        dir={locale === "ar" ? "rtl" : "ltr"}
        lang={locale}
      >
        <DialogHeader>
          <DialogTitle className="leading-snug">{fillText(title, { machine })}</DialogTitle>
          <DialogDescription className={help === copy.intro ? "sr-only" : undefined}>{help}</DialogDescription>
        </DialogHeader>
        {content}
      </DialogContent>
    </Dialog>
  );
}

function useSend(locale: DashboardLocale, onSaved: Props["onSaved"]) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const send = async (path: string, method: "POST" | "PUT", body: unknown): Promise<string | undefined> => {
    setBusy(true);
    setError("");
    const result = await sendChange<ServiceMachine>(path, method, body, serviceCopy[locale].errors);
    setBusy(false);
    if (result.ok) onSaved(result.data);
    else setError(result.error);
    return result.ok ? undefined : result.code;
  };
  return { busy, error, setError, send };
}

const whole = (value: string) => (value === "" ? null : Number(value));

function PlanForm({ locale, today, form, onSaved, onClose }: FormOf<"plan">) {
  const copy = serviceCopy[locale];
  const { plan, last } = form.machine;
  const [hours, setHours] = useState(plan?.everyHours?.toString() ?? "");
  const [months, setMonths] = useState(plan?.everyMonths?.toString() ?? "");
  const [lastOn, setLastOn] = useState(plan?.lastServiceOn ?? last?.on ?? "");
  const [meter, setMeter] = useState((plan ? plan.lastServiceMeter : last?.meter)?.toString() ?? "");
  const { busy, error, setError, send } = useSend(locale, onSaved);
  const submit = () => {
    if (hours === "" && months === "") return setError(copy.needsEvery);
    void send(`/api/company/equipment/${form.machine.id}/service-plan`, "PUT", {
      recordVersion: plan?.recordVersion ?? 0,
      plan: {
        everyHours: whole(hours),
        everyMonths: whole(months),
        lastServiceOn: lastOn,
        lastServiceMeter: meter || null,
      },
    });
  };
  return (
    <FormShell locale={locale} busy={busy} error={error} label={copy.save} onSubmit={submit} onClose={onClose}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={copy.everyHoursField}>
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            max={20000}
            step={1}
            value={hours}
            onChange={(event) => setHours(event.target.value)}
          />
        </Field>
        <Field label={copy.everyMonthsField}>
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            max={120}
            step={1}
            value={months}
            onChange={(event) => setMonths(event.target.value)}
          />
        </Field>
      </div>
      <Field label={copy.lastOnField}>
        <Input type="date" required max={today} value={lastOn} onChange={(event) => setLastOn(event.target.value)} />
      </Field>
      <Field label={copy.lastMeterField} hint={copy.optional}>
        <MeterInput value={meter} onChange={setMeter} />
        <span className="text-muted-foreground block">{copy.lastMeterHelp}</span>
      </Field>
    </FormShell>
  );
}

function MeterInput({
  value,
  required = false,
  onChange,
}: {
  value: string;
  required?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <Input
      type="number"
      inputMode="decimal"
      min={0}
      max={9999999}
      step={0.1}
      required={required}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

function MeterForm({ locale, form, onSaved, onClose }: FormOf<"meter">) {
  const copy = serviceCopy[locale];
  const [meter, setMeter] = useState("");
  // The reading the server called lower than the last one; the same figure sent again says yes to it.
  const [lower, setLower] = useState<string | null>(null);
  const { busy, error, send } = useSend(locale, onSaved);
  const sure = lower !== null && lower === meter;
  const submit = async () => {
    const code = await send(`/api/company/equipment/${form.machine.id}/meter-readings`, "POST", {
      recordVersion: 0,
      reading: { hourMeter: meter, confirmed: sure },
    });
    if (code === "METER_LOWER") setLower(meter);
  };
  return (
    <FormShell
      locale={locale}
      busy={busy}
      error={sure ? copy.meterSure : error}
      label={sure ? copy.meterYes : copy.save}
      onSubmit={submit}
      onClose={onClose}
    >
      <Field label={copy.meterField}>
        <MeterInput required value={meter} onChange={setMeter} />
      </Field>
    </FormShell>
  );
}

function DayForm({ locale, today, form, onSaved, onClose }: FormOf<"day">) {
  const copy = serviceCopy[locale];
  const { machine, planned, on } = form;
  const past = planned !== undefined && planned.fromOn < today;
  const [[from, until], setDays] = useState(
    planned && !past ? [planned.fromOn, planned.untilOn] : [on ?? today, on ?? today],
  );
  const [note, setNote] = useState(planned?.note ?? "");
  const { busy, error, send } = useSend(locale, onSaved);
  return (
    <FormShell
      locale={locale}
      busy={busy}
      error={error}
      label={copy.daySave}
      onSubmit={() =>
        send(
          planned
            ? `/api/company/equipment-services/${planned.id}/change-day`
            : `/api/company/equipment/${machine.id}/services`,
          "POST",
          {
            recordVersion: planned?.recordVersion ?? 0,
            service: { fromOn: from, untilOn: until, note: note.trim() || null },
          },
        )
      }
      onClose={onClose}
    >
      <Dates
        locale={locale}
        today={today}
        from={from}
        until={until}
        onChange={(nextFrom, nextUntil) => setDays([nextFrom, nextUntil])}
      />
      <Field label={copy.dayNote} hint={copy.optional}>
        <Textarea rows={2} maxLength={300} dir="auto" value={note} onChange={(event) => setNote(event.target.value)} />
      </Field>
    </FormShell>
  );
}

function CancelForm({ locale, form, onSaved, onClose }: FormOf<"cancel">) {
  const { busy, error, send } = useSend(locale, onSaved);
  return (
    <FormShell
      locale={locale}
      busy={busy}
      error={error}
      label={serviceCopy[locale].cancelYes}
      onSubmit={() =>
        send(`/api/company/equipment-services/${form.planned.id}/cancel`, "POST", {
          recordVersion: form.planned.recordVersion,
        })
      }
      onClose={onClose}
    >
      {null}
    </FormShell>
  );
}

function RecordForm({ locale, today, form, onSaved, onClose }: FormOf<"record">) {
  const copy = serviceCopy[locale];
  const { machine, planned, done } = form;
  const [on, setOn] = useState(done?.on ?? (planned && planned.untilOn < today ? planned.untilOn : today));
  const [work, setWork] = useState(done?.work ?? planned?.note ?? "");
  const [doneBy, setDoneBy] = useState(done?.doneBy ?? "");
  const [parts, setParts] = useState(done?.partsNote ?? "");
  const [meter, setMeter] = useState(done?.hourMeter?.toString() ?? "");
  const [photos, setPhotos] = useState<File[]>([]);
  const { busy, error, setError, send } = useSend(locale, onSaved);
  const kept = done?.files.length ?? 0;
  const submit = () => {
    if (photos.length + kept > MAX_SERVICE_PHOTOS) return setError(copy.errors.TOO_MANY);
    if (photos.some(({ size }) => size > MAX_PAPER_BYTES)) return setError(copy.errors.TOO_BIG);
    const body = new FormData();
    const service = done ?? planned;
    body.set("service_id", service?.id ?? "");
    body.set("record_version", String(service?.recordVersion ?? 0));
    body.set("done_on", on);
    body.set("done_by", doneBy.trim());
    body.set("work", work.trim());
    body.set("parts_note", parts.trim());
    body.set("hour_meter", meter);
    for (const photo of photos) body.append("photos[]", photo, photo.name);
    void send(`/api/company/equipment/${machine.id}/service-records`, "POST", body);
  };
  return (
    <FormShell locale={locale} busy={busy} error={error} label={copy.recordSave} onSubmit={submit} onClose={onClose}>
      <Field label={copy.doneOnField}>
        <Input type="date" required max={today} value={on} onChange={(event) => setOn(event.target.value)} />
      </Field>
      <Field label={copy.workField}>
        <Textarea
          rows={3}
          required
          maxLength={1000}
          dir="auto"
          placeholder={copy.workPlaceholder}
          value={work}
          onChange={(event) => setWork(event.target.value)}
        />
      </Field>
      <Field label={copy.doneByField} hint={copy.optional}>
        <Input
          maxLength={160}
          dir="auto"
          placeholder={machine.rented ? (machine.rentedFrom ?? copy.rentalCompany) : copy.doneByPlaceholder}
          value={doneBy}
          onChange={(event) => setDoneBy(event.target.value)}
        />
      </Field>
      <Field label={copy.partsField} hint={copy.optional}>
        <Input
          maxLength={500}
          dir="auto"
          placeholder={copy.partsPlaceholder}
          value={parts}
          onChange={(event) => setParts(event.target.value)}
        />
      </Field>
      <Field label={copy.meterAtField} hint={copy.optional}>
        <MeterInput value={meter} onChange={setMeter} />
        <span className="text-muted-foreground block">{copy.meterAtHelp}</span>
      </Field>
      <div className="space-y-1.5 text-sm">
        <p className="font-medium">
          {copy.photosField} <span className="text-muted-foreground font-normal">({copy.optional})</span>
        </p>
        {kept < MAX_SERVICE_PHOTOS ? (
          <FileDropInput
            aria-label={copy.photosField}
            accept={PHOTO_TYPES}
            multiple
            disabled={busy}
            onChange={(event) => {
              setPhotos([...(event.target.files ?? [])]);
              setError("");
            }}
          />
        ) : null}
        <p className="text-muted-foreground">
          {copy.photosHelp} {kept > 0 ? copy.photosMore : null}
        </p>
      </div>
    </FormShell>
  );
}
