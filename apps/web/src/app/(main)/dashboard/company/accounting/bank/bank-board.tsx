"use client";

import { useState } from "react";

import Link from "next/link";

import { PageSection } from "@/components/app/page-frame";
import { StatusBadge, type StatusKey } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import {
  ACCOUNTING_PATH,
  type BankCheque,
  type BankPage,
  day,
  minorFrom,
  moment,
  whole,
} from "@/lib/company/accounting";
import { accountingCopy, put } from "@/lib/i18n/accounting-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { minorToInput } from "@/lib/i18n/money.mjs";

import {
  box,
  Check,
  DateInput,
  Fact,
  Facts,
  Field,
  FormButtons,
  Money,
  MoneyInput,
  NoteLine,
  TextInput,
  tall,
  useAccountingSend,
} from "../accounting-parts";
import { StatementUpload } from "./statement-upload";
import { StatementView } from "./statement-view";

type Item = { id: string; on: string; party: string; reference: string; out: boolean; amount: string };

const dayBefore = (value: string) =>
  new Date(new Date(`${value}T00:00:00Z`).getTime() - 86_400_000).toISOString().slice(0, 10);

/** The bank balance of the old books, and what was already in them but not yet at the bank. */
function StartForm({ locale, data, onDone }: { locale: DashboardLocale; data: BankPage; onDone?: () => void }) {
  const { copy, busy, note, setNote, send } = useAccountingSend(locale);
  const words = copy.bank;
  const bank = data.bank;
  const last = dayBefore(data.startDate);
  const [name, setName] = useState(bank?.name ?? "");
  const [digits, setDigits] = useState(bank?.lastDigits ?? "");
  const [opening, setOpening] = useState(bank ? minorToInput(Math.abs(bank.openingMinor), "EGP") : "");
  const [below, setBelow] = useState((bank?.openingMinor ?? 0) < 0);
  const [items, setItems] = useState<Item[]>(() =>
    (bank?.items ?? []).map((item) => ({
      id: item.id,
      on: item.on,
      party: item.party,
      reference: item.reference ?? "",
      out: item.amountMinor < 0,
      amount: minorToInput(Math.abs(item.amountMinor), "EGP"),
    })),
  );
  const change = (id: string, values: Partial<Item>) =>
    setItems((all) => all.map((item) => (item.id === id ? { ...item, ...values } : item)));

  async function submit() {
    const openingMinor = minorFrom(opening);
    if (openingMinor === null) return setNote({ tone: "bad", text: copy.checkAmount });
    const rows = items.map((item) => {
      const minor = minorFrom(item.amount);
      return minor && item.on && item.party.trim()
        ? {
            id: item.id,
            on: item.on,
            party: item.party.trim(),
            reference: item.reference.trim() || null,
            amountMinor: item.out ? -minor : minor,
          }
        : null;
    });
    if (rows.includes(null)) return setNote({ tone: "bad", text: words.checkItems });
    const sent = await send("/bank", "PUT", {
      bankName: name.trim() || null,
      lastDigits: digits || null,
      openingMinor: below && openingMinor !== 0 ? -openingMinor : openingMinor,
      items: rows,
      recordVersion: bank?.recordVersion ?? 0,
    });
    if (sent.status === "saved") onDone?.();
  }

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <p className="text-sm">{put(words.startHelp, { date: day(data.startDate, locale) })}</p>
      <div className="grid gap-3 md:grid-cols-3">
        <Field label={words.bankName} help={copy.optional}>
          <TextInput value={name} max={60} onChange={setName} />
        </Field>
        <Field label={words.lastDigits} help={words.lastDigitsHelp}>
          <input
            className={`${box} tabular-nums`}
            dir="ltr"
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            pattern="[0-9]{4}"
            value={digits}
            onChange={(event) => setDigits(event.target.value.replace(/\D/g, ""))}
          />
        </Field>
        <div>
          <Field label={words.opening}>
            <MoneyInput copy={copy} value={opening} required onChange={setOpening} />
          </Field>
          <Check label={words.minus} checked={below} onChange={setBelow} />
        </div>
      </div>
      <fieldset className="flex flex-col gap-3">
        <legend className="text-sm font-medium">{words.onTheWay}</legend>
        <p className="text-muted-foreground text-xs">{words.onTheWayHelp}</p>
        {items.map((item, index) => (
          <div key={item.id} className="grid gap-3 rounded-lg border p-4 md:grid-cols-5">
            <Field label={words.party}>
              <TextInput value={item.party} max={160} required onChange={(party) => change(item.id, { party })} />
            </Field>
            <Field label={copy.date}>
              <DateInput value={item.on} max={last} onChange={(on) => change(item.id, { on })} />
            </Field>
            <Field label={words.direction}>
              <select
                className={box}
                value={item.out ? "out" : "in"}
                onChange={(event) => change(item.id, { out: event.target.value === "out" })}
              >
                <option value="out">{words.out}</option>
                <option value="in">{words.in}</option>
              </select>
            </Field>
            <Field label={copy.amount}>
              <MoneyInput copy={copy} value={item.amount} required onChange={(amount) => change(item.id, { amount })} />
            </Field>
            <Field label={copy.reference} help={copy.optional}>
              <TextInput
                value={item.reference}
                max={80}
                dir="ltr"
                onChange={(reference) => change(item.id, { reference })}
              />
            </Field>
            <div className="md:col-span-5">
              <Button
                type="button"
                variant="outline"
                className={tall}
                onClick={() => setItems((all) => all.filter((one) => one.id !== item.id))}
              >
                {put(words.removeItem, { number: whole(index + 1, locale) })}
              </Button>
            </div>
          </div>
        ))}
        {items.length < 200 ? (
          <div>
            <Button
              type="button"
              variant="outline"
              className={tall}
              onClick={() =>
                setItems((all) => [
                  ...all,
                  { id: crypto.randomUUID(), on: last, party: "", reference: "", out: true, amount: "" },
                ])
              }
            >
              {words.addItem}
            </Button>
          </div>
        ) : null}
      </fieldset>
      {bank === null ? <p className="text-muted-foreground text-sm">{words.listAgain}</p> : null}
      <NoteLine note={note} />
      {onDone ? (
        <FormButtons copy={copy} busy={busy} onCancel={onDone} />
      ) : (
        <div>
          <Button type="submit" className={tall} disabled={busy}>
            {busy ? copy.saving : copy.save}
          </Button>
        </div>
      )}
    </form>
  );
}

const CHEQUE_TONES: Record<BankCheque["state"], StatusKey> = {
  later: "pending",
  "not-cashed": "at-risk",
  "on-statement": "in-review",
};

function Cheques({ locale, cheques }: { locale: DashboardLocale; cheques: BankCheque[] }) {
  const words = accountingCopy[locale].bank;
  return (
    <PageSection title={words.cheques}>
      {cheques.length === 0 ? (
        <p className="text-muted-foreground text-sm">{words.noCheques}</p>
      ) : (
        <ul aria-label={words.chequesHelp} className="divide-y text-sm">
          {cheques.map((cheque) => (
            <li
              key={cheque.id}
              className="grid gap-x-4 gap-y-1 py-3 md:grid-cols-[8rem_1fr_12rem_9rem] md:items-center"
            >
              <span className="font-medium">{day(cheque.on, locale)}</span>
              <span className="min-w-0">
                {cheque.billId ? (
                  <Link
                    className="underline underline-offset-4"
                    href={`${ACCOUNTING_PATH}/bills/${cheque.billId}`}
                    prefetch={false}
                  >
                    <bdi>{cheque.party}</bdi>
                  </Link>
                ) : (
                  <bdi>{cheque.party}</bdi>
                )}
                {cheque.reference ? (
                  <span className="text-muted-foreground">
                    {" · "}
                    {put(words.cheque, { number: cheque.reference })}
                  </span>
                ) : null}
                {cheque.state === "later" ? (
                  <span className="text-muted-foreground block text-xs">{words.unpaidUntil}</span>
                ) : null}
              </span>
              <StatusBadge status={CHEQUE_TONES[cheque.state]}>{words.chequeStates[cheque.state]}</StatusBadge>
              <Money minor={cheque.amountMinor} locale={locale} className="font-medium md:text-end" />
            </li>
          ))}
        </ul>
      )}
    </PageSection>
  );
}

export function BankBoard({ locale, data, asked }: { locale: DashboardLocale; data: BankPage; asked: boolean }) {
  const copy = accountingCopy[locale];
  const words = copy.bank;
  const [changing, setChanging] = useState(false);
  const { bank, statement } = data;

  if (bank === null) {
    return (
      <>
        <PageSection title={words.startTitle}>
          {data.canKeep ? (
            <StartForm locale={locale} data={data} />
          ) : (
            <p className="text-muted-foreground text-sm">{words.startWait}</p>
          )}
        </PageSection>
        <Cheques locale={locale} cheques={data.cheques} />
      </>
    );
  }
  return (
    <>
      {asked ? (
        <Button asChild variant="outline" className={`${tall} self-start`}>
          <Link href={`${ACCOUNTING_PATH}/bank`} prefetch={false}>
            {words.back}
          </Link>
        </Button>
      ) : null}
      {statement ? <StatementView locale={locale} data={data} statement={statement} /> : null}
      {data.canUpload && !asked ? <StatementUpload locale={locale} data={data} /> : null}
      <Cheques locale={locale} cheques={data.cheques} />
      <PageSection title={words.history}>
        {data.statements.length === 0 ? (
          <p className="text-muted-foreground text-sm">{words.noHistory}</p>
        ) : (
          <ul className="divide-y text-sm">
            {data.statements.map((one) => (
              <li key={one.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span className="min-w-0">
                  <Link
                    className="font-medium underline underline-offset-4"
                    href={`${ACCOUNTING_PATH}/bank?statement=${one.id}`}
                    prefetch={false}
                  >
                    {put(words.period, { from: day(one.from, locale), to: day(one.to, locale) })}
                  </Link>
                  <span className="text-muted-foreground block text-xs">
                    {put(words.confirmedBy, {
                      name: one.confirmedBy ?? "—",
                      when: moment(one.confirmedAt, locale),
                    })}
                  </span>
                </span>
                <Money minor={one.closingMinor} locale={locale} className="font-medium" />
              </li>
            ))}
          </ul>
        )}
      </PageSection>
      <PageSection title={words.startTitle}>
        {changing && bank.canChange ? (
          <StartForm locale={locale} data={data} onDone={() => setChanging(false)} />
        ) : (
          <div className="flex flex-col gap-4">
            <Facts>
              <Fact label={words.bankName}>
                <bdi>{bank.name ?? "—"}</bdi>
              </Fact>
              <Fact label={words.lastDigits}>
                <bdi dir="ltr">{bank.lastDigits ?? "—"}</bdi>
              </Fact>
              <Fact label={words.opening}>
                <Money minor={bank.openingMinor} locale={locale} />
              </Fact>
              <Fact label={words.onTheWay}>{whole(bank.items.length, locale)}</Fact>
            </Facts>
            {bank.canChange ? (
              <div>
                <Button variant="outline" className={tall} onClick={() => setChanging(true)}>
                  {copy.change}
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </PageSection>
    </>
  );
}
