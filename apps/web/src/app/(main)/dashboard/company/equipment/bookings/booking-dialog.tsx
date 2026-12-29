"use client";

import { type FormEvent, type ReactNode, useId, useState } from "react";

import { FileDropInput } from "@/components/file-drop-input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { dayText, fillText, MAX_PAPER_BYTES, type Machine, sendChange } from "@/lib/company/equipment";
import {
  type Booking,
  type BookingSite,
  type BookingStep,
  bookingCopy,
  type ServiceDays,
} from "@/lib/company/equipment-bookings";
import { takenBy } from "@/lib/company/equipment-use.mjs";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { Field } from "../equipment-forms";
import { daysOf, machineTitle } from "./booking-card";

export type BookingForm = { kind: "new" } | { kind: Exclude<BookingStep, "send" | "cancel">; booking: Booking };

type Props = {
  locale: DashboardLocale;
  form: BookingForm | null;
  today: string;
  sites: readonly BookingSite[];
  /** Only for whoever looks after the list; the site asks without naming a machine. */
  machines: readonly Machine[] | null;
  bookings: readonly Booking[];
  services: readonly ServiceDays[];
  onSaved: (booking: Booking) => void;
  onClose: () => void;
};

/** The one window every booking step opens in. */
export function BookingDialog({ locale, form, onClose, ...rest }: Props) {
  const copy = bookingCopy[locale];
  const machine = form && form.kind !== "new" ? machineTitle(form.booking) : "";
  const titles: Record<BookingForm["kind"], string> = {
    new: rest.machines ? copy.book : copy.ask,
    approve: copy.steps.approve,
    refuse: copy.steps.refuse,
    changeDates: copy.steps.changeDates,
    arrive: fillText(copy.arriveTitle, { machine }),
    return: fillText(copy.returnTitle, { machine }),
  };
  return (
    <Dialog open={form !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg"
        dir={locale === "ar" ? "rtl" : "ltr"}
        lang={locale}
      >
        {form ? (
          <>
            <DialogHeader>
              <DialogTitle>{titles[form.kind]}</DialogTitle>
              <DialogDescription dir="auto" className={form.kind === "new" ? "sr-only" : undefined}>
                {form.kind === "new"
                  ? copy.intro
                  : `${form.booking.wanted} · ${form.booking.project} · ${daysOf(form.booking, locale)}`}
              </DialogDescription>
            </DialogHeader>
            <StepForm locale={locale} form={form} onClose={onClose} {...rest} />
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function StepForm(props: Omit<Props, "form"> & { form: BookingForm }) {
  const { form } = props;
  if (form.kind === "new") return <NewForm {...props} />;
  if (form.kind === "arrive" || form.kind === "return")
    return <MoveForm {...props} booking={form.booking} step={form.kind} />;
  if (form.kind === "refuse") return <RefuseForm {...props} booking={form.booking} />;
  if (form.kind === "changeDates") return <DatesForm {...props} booking={form.booking} />;
  return <ApproveForm {...props} booking={form.booking} />;
}

/** Sends the form once and keeps the answer. */
function useSave({ locale, onSaved }: Pick<Props, "locale" | "onSaved">) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async (path: string, body: unknown) => {
    setBusy(true);
    setError("");
    const result = await sendChange<Booking>(
      `/api/company/equipment-bookings${path}`,
      "POST",
      body,
      bookingCopy[locale].errors,
    );
    setBusy(false);
    if (result.ok) onSaved(result.data);
    else setError(result.error);
  };
  return { busy, error, setError, save };
}

/** The buttons and the message under every form of Equipment. */
export function FormShell({
  locale,
  busy,
  error,
  label,
  blocked = false,
  onSubmit,
  onClose,
  children,
}: {
  locale: DashboardLocale;
  busy: boolean;
  error: string;
  label: string;
  blocked?: boolean;
  onSubmit: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const copy = bookingCopy[locale];
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
  };
  return (
    <form className="space-y-4" onSubmit={submit}>
      {children}
      {error ? (
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          {copy.back}
        </Button>
        <Button type="submit" disabled={busy || blocked}>
          {busy ? copy.saving : label}
        </Button>
      </div>
    </form>
  );
}

/** A machine nobody booked may still stand on a site, put there by hand; say so before it is promised elsewhere. */
export function machineAndPlace(machine: Machine, locale: DashboardLocale): string {
  const name = `${machine.name} ${machine.code}`;
  return machine.project && !machine.booking
    ? fillText(bookingCopy[locale].nowAt, { machine: name, project: machine.project })
    : name;
}

/** Machines of the list, free ones first; the others say why they cannot be booked. */
export function MachineSelect({
  locale,
  today,
  machines,
  bookings,
  services,
  from,
  until,
  value,
  onChange,
}: Pick<Props, "locale" | "today" | "bookings" | "services"> & {
  machines: readonly Machine[];
  from: string;
  until: string;
  value: string;
  onChange: (machineId: string) => void;
}) {
  const copy = bookingCopy[locale];
  const reason = (machine: Machine) => {
    if (machine.blocked) return copy.why.paper;
    if (machine.status === "stopped") return copy.why.stopped;
    if (!from || !until) return null;
    const other = takenBy(bookings, machine.id, from, until, today);
    if (other) {
      return fillText(copy.why.busy, {
        from: dayText(other.fromOn, locale),
        until: dayText(other.untilOn, locale),
        project: other.project,
      });
    }
    const service = services.find(
      ({ machineId, fromOn, untilOn }) => machineId === machine.id && fromOn <= until && untilOn >= from,
    );
    return service
      ? fillText(copy.why.service, { from: dayText(service.fromOn, locale), until: dayText(service.untilOn, locale) })
      : null;
  };
  const listed = machines
    .filter(({ onList }) => onList)
    .map((machine) => ({ machine, reason: reason(machine) }))
    .sort((a, b) => a.machine.name.localeCompare(b.machine.name) || a.machine.code.localeCompare(b.machine.code));
  const free = listed.filter((one) => one.reason === null);
  const taken = listed.filter((one) => one.reason !== null);
  return (
    <>
      <Field label={copy.machine}>
        <NativeSelect className="w-full" required value={value} onChange={(event) => onChange(event.target.value)}>
          <option value="">{copy.chooseMachine}</option>
          {free.length > 0 ? (
            <optgroup label={copy.free}>
              {free.map(({ machine }) => (
                <option key={machine.id} value={machine.id}>
                  {machineAndPlace(machine, locale)}
                </option>
              ))}
            </optgroup>
          ) : null}
          {taken.length > 0 ? (
            <optgroup label={copy.notFree}>
              {taken.map((one) => (
                <option key={one.machine.id} value={one.machine.id} disabled>
                  {`${one.machine.name} ${one.machine.code}: ${one.reason}`}
                </option>
              ))}
            </optgroup>
          ) : null}
        </NativeSelect>
      </Field>
      {free.length === 0 ? <p className="text-warning text-sm">{copy.nothingFree}</p> : null}
    </>
  );
}

export function Dates({
  locale,
  today,
  from,
  until,
  fromFixed = false,
  onChange,
}: {
  locale: DashboardLocale;
  today: string;
  from: string;
  until: string;
  fromFixed?: boolean;
  onChange: (from: string, until: string) => void;
}) {
  const copy = bookingCopy[locale];
  return (
    <div className="grid grid-cols-2 gap-4">
      <Field label={copy.from}>
        <Input
          type="date"
          required
          disabled={fromFixed}
          value={from}
          onChange={(event) =>
            onChange(event.target.value, until && until < event.target.value ? event.target.value : until)
          }
        />
      </Field>
      <Field label={copy.until}>
        <Input
          type="date"
          required
          min={from > today ? from : today}
          value={until}
          onChange={(event) => onChange(from, event.target.value)}
        />
      </Field>
    </div>
  );
}

function NewForm({ locale, today, sites, machines, bookings, services, onSaved, onClose }: Props) {
  const copy = bookingCopy[locale];
  const listId = useId();
  const [contractId, setContractId] = useState(sites.length === 1 ? sites[0].contractId : "");
  const [machineId, setMachineId] = useState("");
  const [wanted, setWanted] = useState("");
  const [purpose, setPurpose] = useState("");
  const [[from, until], setDays] = useState([today, today]);
  const { busy, error, save } = useSave({ locale, onSaved });
  const work = sites.find((site) => site.contractId === contractId)?.work ?? [];
  const chosen = machines?.find(({ id }) => id === machineId);
  const submit = () =>
    save("", {
      recordVersion: 0,
      booking: {
        contractId,
        machineId: machines ? machineId : null,
        wanted: machines ? (chosen?.name ?? "") : wanted.trim(),
        purpose: purpose.trim() || null,
        fromOn: from,
        untilOn: until,
      },
    });
  return (
    <FormShell
      locale={locale}
      busy={busy}
      error={error}
      label={machines ? copy.bookSave : copy.askSave}
      onSubmit={submit}
      onClose={onClose}
    >
      {sites.length > 1 ? (
        <Field label={copy.project}>
          <NativeSelect
            className="w-full"
            required
            value={contractId}
            onChange={(event) => setContractId(event.target.value)}
          >
            <option value="" />
            {sites.map((site) => (
              <option key={site.contractId} value={site.contractId}>
                {site.project}
              </option>
            ))}
          </NativeSelect>
        </Field>
      ) : null}
      {machines && sites.length === 1 ? (
        <p className="text-sm">
          <span className="text-muted-foreground">{copy.project}: </span>
          <bdi className="font-medium">{sites[0].project}</bdi>
        </p>
      ) : null}
      {machines ? null : (
        <Field label={copy.wanted}>
          <Input
            required
            maxLength={120}
            dir="auto"
            placeholder={copy.wantedPlaceholder}
            value={wanted}
            onChange={(event) => setWanted(event.target.value)}
          />
        </Field>
      )}
      <Dates
        locale={locale}
        today={today}
        from={from}
        until={until}
        onChange={(nextFrom, nextUntil) => {
          setDays([nextFrom, nextUntil]);
          setMachineId("");
        }}
      />
      {machines ? (
        <MachineSelect
          locale={locale}
          today={today}
          machines={machines}
          bookings={bookings}
          services={services}
          from={from}
          until={until}
          value={machineId}
          onChange={setMachineId}
        />
      ) : null}
      <Field label={copy.purposeField} hint={copy.optional}>
        <Input
          maxLength={200}
          dir="auto"
          list={work.length > 0 ? listId : undefined}
          placeholder={copy.purposePlaceholder}
          value={purpose}
          onChange={(event) => setPurpose(event.target.value)}
        />
      </Field>
      {work.length > 0 ? (
        <datalist id={listId}>
          {work.map((line) => (
            <option key={line} value={line} />
          ))}
        </datalist>
      ) : null}
    </FormShell>
  );
}

type StepProps = Omit<Props, "form"> & { booking: Booking };

function ApproveForm({ locale, today, machines, bookings, services, booking, onSaved, onClose }: StepProps) {
  const copy = bookingCopy[locale];
  const [machineId, setMachineId] = useState("");
  const { busy, error, save } = useSave({ locale, onSaved });
  return (
    <FormShell
      locale={locale}
      busy={busy}
      error={error}
      label={copy.approveSave}
      onSubmit={() => save(`/${booking.id}/approve`, { machineId, recordVersion: booking.recordVersion })}
      onClose={onClose}
    >
      <MachineSelect
        locale={locale}
        today={today}
        machines={machines ?? []}
        bookings={bookings}
        services={services}
        from={booking.fromOn}
        until={booking.untilOn}
        value={machineId}
        onChange={setMachineId}
      />
    </FormShell>
  );
}

function RefuseForm({ locale, booking, onSaved, onClose }: StepProps) {
  const copy = bookingCopy[locale];
  const [reason, setReason] = useState("");
  const { busy, error, save } = useSave({ locale, onSaved });
  return (
    <FormShell
      locale={locale}
      busy={busy}
      error={error}
      label={copy.refuseSave}
      onSubmit={() => save(`/${booking.id}/refuse`, { reason: reason.trim(), recordVersion: booking.recordVersion })}
      onClose={onClose}
    >
      <Field label={copy.reason}>
        <Input required maxLength={300} dir="auto" value={reason} onChange={(event) => setReason(event.target.value)} />
      </Field>
    </FormShell>
  );
}

function DatesForm({ locale, today, booking, onSaved, onClose }: StepProps) {
  const copy = bookingCopy[locale];
  const out = booking.state === "sent" || booking.state === "arrived";
  const [[from, until], setDays] = useState([booking.fromOn, booking.untilOn]);
  const { busy, error, save } = useSave({ locale, onSaved });
  return (
    <FormShell
      locale={locale}
      busy={busy}
      error={error}
      label={copy.datesSave}
      onSubmit={() =>
        save(`/${booking.id}/change-dates`, {
          dates: { fromOn: from, untilOn: until },
          recordVersion: booking.recordVersion,
        })
      }
      onClose={onClose}
    >
      <Dates
        locale={locale}
        today={today}
        from={from}
        until={until}
        fromFixed={out}
        onChange={(nextFrom, nextUntil) => setDays([nextFrom, nextUntil])}
      />
      {out ? <p className="text-muted-foreground text-sm">{copy.datesOut}</p> : null}
    </FormShell>
  );
}

function MoveForm({ locale, booking, step, onSaved, onClose }: StepProps & { step: "arrive" | "return" }) {
  const copy = bookingCopy[locale];
  const [photo, setPhoto] = useState<File | null>(null);
  const [meter, setMeter] = useState("");
  const [note, setNote] = useState("");
  const { busy, error, setError, save } = useSave({ locale, onSaved });
  const submit = () => {
    if (!photo) return setError(copy.photoNeeded);
    if (photo.size > MAX_PAPER_BYTES) return setError(copy.errors.TOO_BIG);
    const body = new FormData();
    body.append("photo", photo, photo.name);
    body.append("hour_meter", meter.trim());
    body.append("note", note.trim());
    body.append("record_version", String(booking.recordVersion));
    void save(`/${booking.id}/${step}`, body);
  };
  return (
    <FormShell
      locale={locale}
      busy={busy}
      error={error}
      label={step === "arrive" ? copy.arriveSave : copy.returnSave}
      onSubmit={submit}
      onClose={onClose}
    >
      <div className="space-y-1.5 text-sm">
        <p className="font-medium">{copy.photoField}</p>
        <FileDropInput
          aria-label={copy.photoField}
          accept="image/jpeg,image/png,image/webp"
          capture="environment"
          disabled={busy}
          onChange={(event) => {
            setPhoto(event.target.files?.[0] ?? null);
            setError("");
          }}
        />
        <p className="text-muted-foreground">{copy.photoHelp}</p>
      </div>
      <Field label={copy.meterField}>
        <Input
          type="number"
          inputMode="decimal"
          min={booking.arrival?.hourMeter ?? 0}
          max={9_999_999}
          step="0.1"
          value={meter}
          onChange={(event) => setMeter(event.target.value)}
        />
        <span className="text-muted-foreground block">{copy.meterHelp}</span>
      </Field>
      <Field label={copy.note} hint={copy.optional}>
        <Input maxLength={300} dir="auto" value={note} onChange={(event) => setNote(event.target.value)} />
      </Field>
    </FormShell>
  );
}
