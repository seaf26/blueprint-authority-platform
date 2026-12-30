"use client";

import { useState } from "react";

import { PageSection } from "@/components/app/page-frame";
import { StatusBadge } from "@/components/app/status-badge";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import {
  type Certificate,
  type CertificateParts,
  type ContractPayment,
  day,
  egp,
  type MoneyDue,
  minorFrom,
  partsTotal,
} from "@/lib/company/accounting";
import { type AccountingCopy, accountingCopy, put } from "@/lib/i18n/accounting-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { minorToInput } from "@/lib/i18n/money.mjs";

import {
  box,
  DateInput,
  Fact,
  Facts,
  Field,
  FormButtons,
  Money,
  MoneyInput,
  NoteLine,
  placeLabel,
  ReasonStep,
  TextInput,
  tall,
  useAccountingSend,
} from "../accounting-parts";

const PARTS = [
  ["workMinor", "work"],
  ["vatMinor", "vat"],
  ["retentionMinor", "retention"],
  ["advanceMinor", "advance"],
  ["deductionMinor", "deduction"],
] as const;
type Typed = Record<keyof CertificateParts, string>;

const typedFrom = (parts: CertificateParts | null): Typed => {
  const text = (minor: number | undefined) => (minor ? minorToInput(minor, "EGP") : "");
  return {
    workMinor: text(parts?.workMinor),
    vatMinor: text(parts?.vatMinor),
    retentionMinor: text(parts?.retentionMinor),
    advanceMinor: text(parts?.advanceMinor),
    deductionMinor: text(parts?.deductionMinor),
  };
};

/** The typed parts as piastres; an empty box is zero. Null while one of them is not an amount. */
function read(typed: Typed): CertificateParts | null {
  const of = (key: keyof CertificateParts) => (typed[key].trim() === "" ? 0 : minorFrom(typed[key]));
  const [workMinor, vatMinor, retentionMinor, advanceMinor, deductionMinor] = PARTS.map(([key]) => of(key));
  return workMinor == null ||
    vatMinor == null ||
    retentionMinor == null ||
    advanceMinor == null ||
    deductionMinor == null
    ? null
    : { workMinor, vatMinor, retentionMinor, advanceMinor, deductionMinor };
}

function PartsFields({
  copy,
  typed,
  onChange,
}: {
  copy: AccountingCopy;
  typed: Typed;
  onChange: (typed: Typed) => void;
}) {
  return (
    <div className="grid gap-3 md:grid-cols-3">
      {PARTS.map(([key, word]) => (
        <Field key={key} label={copy.due[word]}>
          <MoneyInput
            copy={copy}
            value={typed[key]}
            required={key === "workMinor"}
            onChange={(value) => onChange({ ...typed, [key]: value })}
          />
        </Field>
      ))}
    </div>
  );
}

function PartsForm({
  locale,
  certificate,
  onDone,
}: {
  locale: DashboardLocale;
  certificate: Certificate;
  onDone: () => void;
}) {
  const { copy, busy, note, setNote, send } = useAccountingSend(locale);
  const [typed, setTyped] = useState(() => typedFrom(certificate.split));
  const parts = read(typed);
  const gap = parts ? certificate.approvedMinor - partsTotal(parts) : null;

  async function submit() {
    if (!parts) return setNote({ tone: "bad", text: copy.checkAmount });
    const sent = await send(`/certificates/${certificate.id}/parts`, "PUT", {
      ...parts,
      recordVersion: certificate.splitVersion,
    });
    if (sent.status === "saved") onDone();
  }

  return (
    <form
      className="flex flex-col gap-4 rounded-lg border p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <p className="text-sm">
        {put(copy.due.partsHelp, { amount: `${egp(certificate.approvedMinor, locale)} ${copy.amountUnit}` })}
      </p>
      <PartsFields copy={copy} typed={typed} onChange={setTyped} />
      <p className={`text-sm font-medium ${gap === 0 ? "text-success" : ""}`} aria-live="polite">
        {gap === 0 ? (
          `\u2713 ${copy.due.addsUp}`
        ) : (
          <>
            {copy.due.difference}: <Money minor={gap} locale={locale} />
          </>
        )}
      </p>
      <NoteLine note={note} />
      <FormButtons copy={copy} busy={busy} onCancel={onDone} />
    </form>
  );
}

function ReceiveForm({
  locale,
  certificate,
  today,
  onDone,
}: {
  locale: DashboardLocale;
  certificate: Certificate;
  today: string;
  onDone: () => void;
}) {
  const { copy, busy, note, setNote, send } = useAccountingSend(locale);
  const [id] = useState(() => crypto.randomUUID());
  const [receivedOn, setReceivedOn] = useState(today);
  const [amount, setAmount] = useState(minorToInput(certificate.leftMinor, "EGP"));
  const [reference, setReference] = useState("");

  async function submit() {
    const amountMinor = minorFrom(amount);
    if (!amountMinor) return setNote({ tone: "bad", text: copy.checkAmount });
    const sent = await send(`/outside-certificates/${certificate.id}/receipts`, "POST", {
      id,
      receivedOn,
      amountMinor,
      reference: reference.trim() || null,
    });
    if (sent.status === "saved") onDone();
  }

  return (
    <form
      className="flex flex-col gap-4 rounded-lg border p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="grid gap-3 md:grid-cols-3">
        <Field label={copy.amount}>
          <MoneyInput copy={copy} value={amount} required onChange={setAmount} />
        </Field>
        <Field label={copy.due.receivedOn}>
          <DateInput value={receivedOn} max={today} onChange={setReceivedOn} />
        </Field>
        <Field label={copy.reference} help={copy.optional}>
          <TextInput value={reference} max={80} dir="ltr" onChange={setReference} />
        </Field>
      </div>
      <NoteLine note={note} />
      <FormButtons copy={copy} busy={busy} onCancel={onDone} />
    </form>
  );
}

function OutsideForm({ locale, data, onDone }: { locale: DashboardLocale; data: MoneyDue; onDone: () => void }) {
  const { copy, busy, note, setNote, send } = useAccountingSend(locale);
  const places = data.places.filter((place) => place.kind === "outside" && place.active);
  const [id] = useState(() => crypto.randomUUID());
  const [placeId, setPlaceId] = useState(places[0]?.id ?? "");
  const [number, setNumber] = useState("");
  const [approvedOn, setApprovedOn] = useState(data.today);
  const [dueDate, setDueDate] = useState("");
  const [typed, setTyped] = useState(() => typedFrom(null));
  const parts = read(typed);

  async function submit() {
    if (!parts || partsTotal(parts) < 1) return setNote({ tone: "bad", text: copy.checkAmount });
    const sent = await send("/outside-certificates", "POST", {
      ...parts,
      id,
      placeId,
      number: number.trim(),
      approvedOn,
      dueDate: dueDate || null,
    });
    if (sent.status === "saved") onDone();
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="grid gap-3 md:grid-cols-4">
        <Field label={copy.project}>
          <select className={box} value={placeId} onChange={(event) => setPlaceId(event.target.value)}>
            {places.map((place) => (
              <option key={place.id} value={place.id}>
                {place.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label={copy.due.number}>
          <TextInput value={number} max={60} required dir="ltr" onChange={setNumber} />
        </Field>
        <Field label={copy.due.approvedOn}>
          <DateInput value={approvedOn} max={data.today} onChange={setApprovedOn} />
        </Field>
        <Field label={copy.due.dueOn} help={copy.optional}>
          <DateInput value={dueDate} min={approvedOn} required={false} onChange={setDueDate} />
        </Field>
      </div>
      <PartsFields copy={copy} typed={typed} onChange={setTyped} />
      <p className="text-sm font-medium">
        {copy.due.approved}: <Money minor={parts ? partsTotal(parts) : null} locale={locale} /> {copy.amountUnit}
      </p>
      <p className="text-muted-foreground text-xs">{copy.bills.typedHelp}</p>
      <NoteLine note={note} />
      <FormButtons copy={copy} busy={busy} onCancel={onDone} />
    </form>
  );
}

function CertificateCard({
  locale,
  certificate,
  data,
}: {
  locale: DashboardLocale;
  certificate: Certificate;
  data: MoneyDue;
}) {
  const { copy, busy, note, send } = useAccountingSend(locale);
  const words = copy.due;
  const [open, setOpen] = useState<"parts" | "receive" | null>(null);
  const late = certificate.leftMinor > 0 && certificate.dueDate !== null && certificate.dueDate < data.today;
  const { split } = certificate;
  return (
    <PageSection
      title={
        <>
          {certificate.number
            ? put(words.certificate, { number: certificate.number })
            : put(words.certificateOf, { date: day(certificate.approvedOn, locale) })}
          <span className="text-muted-foreground block text-sm font-normal">
            {placeLabel(data.places, certificate.placeId, locale, copy)}
          </span>
        </>
      }
      action={
        <StatusBadge status={certificate.leftMinor === 0 ? "approved" : late ? "overdue" : "in-review"} locale={locale}>
          {certificate.leftMinor === 0 ? words.paid : late ? words.late : words.waiting}
        </StatusBadge>
      }
    >
      <div className="flex flex-col gap-4">
        <Facts>
          <Fact label={words.approved}>
            <Money minor={certificate.approvedMinor} locale={locale} />
          </Fact>
          <Fact label={words.received}>
            <Money minor={certificate.receivedMinor} locale={locale} />
          </Fact>
          <Fact label={words.left}>
            <Money minor={certificate.leftMinor} locale={locale} />
          </Fact>
          <Fact label={words.dueOn}>{certificate.dueDate ? day(certificate.dueDate, locale) : words.noDue}</Fact>
          <Fact label={words.approvedOn}>{day(certificate.approvedOn, locale)}</Fact>
          {certificate.toConfirmMinor > 0 ? (
            <Fact label={words.toConfirm}>
              <Money minor={certificate.toConfirmMinor} locale={locale} />
            </Fact>
          ) : null}
          {certificate.unsettledMinor !== 0 ? (
            <Fact label={words.unsettledPart} help={words.unsettledPartHelp}>
              <Money minor={certificate.unsettledMinor} locale={locale} />
            </Fact>
          ) : null}
        </Facts>
        {split ? (
          <div className="flex flex-col gap-3 border-t pt-4 text-sm">
            <h3 className="font-medium">{words.parts}</h3>
            <Facts>
              {PARTS.map(([key, word]) => (
                <Fact key={key} label={words[word]}>
                  <Money minor={split[key]} locale={locale} />
                </Fact>
              ))}
            </Facts>
            {certificate.splitSource === "calculated" || certificate.splitSource === "certificate" ? (
              <p className="text-muted-foreground text-xs">
                {certificate.splitSource === "certificate" ? words.fromCertificate : words.calculated}
              </p>
            ) : null}
          </div>
        ) : (
          <p className="text-warning text-sm font-medium">{words.partsNeeded}</p>
        )}
        <NoteLine note={note} />
        {open === "parts" ? (
          <PartsForm locale={locale} certificate={certificate} onDone={() => setOpen(null)} />
        ) : open === "receive" ? (
          <ReceiveForm locale={locale} certificate={certificate} today={data.today} onDone={() => setOpen(null)} />
        ) : data.canEnter ? (
          <div className="flex flex-wrap gap-2">
            {certificate.source === "app" &&
            certificate.splitSource !== "calculated" &&
            certificate.splitSource !== "certificate" ? (
              <Button variant={split ? "outline" : "default"} className={tall} onClick={() => setOpen("parts")}>
                {split ? copy.change : words.writeParts}
              </Button>
            ) : null}
            {certificate.source === "outside" && certificate.leftMinor > 0 ? (
              <Button className={tall} onClick={() => setOpen("receive")}>
                {words.receive}
              </Button>
            ) : null}
            {certificate.source === "outside" && certificate.receivedMinor === 0 ? (
              <ReasonStep
                copy={copy}
                busy={busy}
                label={words.undo}
                onSend={(reason) => void send(`/outside-certificates/${certificate.id}/cancel`, "POST", { reason })}
              />
            ) : null}
          </div>
        ) : null}
      </div>
    </PageSection>
  );
}

/** The advance, retention given back, or a settlement: read from the payment records, nothing to type. */
function PaymentCard({ locale, payment, data }: { locale: DashboardLocale; payment: ContractPayment; data: MoneyDue }) {
  const copy = accountingCopy[locale];
  const words = copy.due;
  const paid = payment.leftMinor === 0;
  return (
    <PageSection
      title={
        <>
          {words.paymentKinds[payment.kind]}
          <span className="text-muted-foreground block text-sm font-normal">
            {placeLabel(data.places, payment.placeId, locale, copy)}
          </span>
        </>
      }
      action={
        <StatusBadge status={paid ? "approved" : "in-review"} locale={locale}>
          {paid ? words.paid : words.waiting}
        </StatusBadge>
      }
    >
      <Facts>
        <Fact label={words.approved}>
          <Money minor={payment.approvedMinor} locale={locale} />
        </Fact>
        <Fact label={words.received}>
          <Money minor={payment.receivedMinor} locale={locale} />
        </Fact>
        <Fact label={words.left}>
          <Money minor={payment.leftMinor} locale={locale} />
        </Fact>
        <Fact label={words.approvedOn}>{day(payment.approvedOn, locale)}</Fact>
        {payment.toConfirmMinor > 0 ? (
          <Fact label={words.toConfirm}>
            <Money minor={payment.toConfirmMinor} locale={locale} />
          </Fact>
        ) : null}
        {payment.vatMinor > 0 ? (
          <Fact label={words.vat}>
            <Money minor={payment.vatMinor} locale={locale} />
          </Fact>
        ) : null}
        {payment.deductionMinor > 0 ? (
          <Fact label={words.deduction}>
            <Money minor={payment.deductionMinor} locale={locale} />
          </Fact>
        ) : null}
      </Facts>
    </PageSection>
  );
}

export function MoneyDueBoard({ locale, data }: { locale: DashboardLocale; data: MoneyDue }) {
  const copy = accountingCopy[locale];
  const words = copy.due;
  const [adding, setAdding] = useState(false);
  const canAdd = data.canEnter && data.places.some((place) => place.kind === "outside" && place.active);
  return (
    <>
      {adding ? (
        <PageSection title={words.addOutside}>
          <OutsideForm locale={locale} data={data} onDone={() => setAdding(false)} />
        </PageSection>
      ) : canAdd ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button className={tall} onClick={() => setAdding(true)}>
            {words.addOutside}
          </Button>
          <span className="text-muted-foreground text-sm">{words.addOutsideHelp}</span>
        </div>
      ) : null}
      {data.certificates.length + data.payments.length === 0 ? (
        <EmptyState title={words.none} description={words.noneHelp} />
      ) : (
        <>
          <PageSection title={copy.total}>
            <Facts>
              <Fact label={words.toReceive}>
                <Money minor={data.dueMinor} locale={locale} className="text-lg" />
              </Fact>
              <Fact label={words.held} help={words.heldHelp}>
                <Money minor={data.retentionMinor} locale={locale} className="text-lg" />
              </Fact>
              {data.unsettledMinor !== 0 ? (
                <Fact label={words.unsettled} help={words.unsettledHelp}>
                  <Money minor={data.unsettledMinor} locale={locale} className="text-lg" />
                </Fact>
              ) : null}
            </Facts>
          </PageSection>
          {data.payments.map((payment) => (
            <PaymentCard key={payment.id} locale={locale} payment={payment} data={data} />
          ))}
          {data.certificates.map((certificate) => (
            <CertificateCard key={certificate.id} locale={locale} certificate={certificate} data={data} />
          ))}
        </>
      )}
    </>
  );
}
