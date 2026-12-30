"use client";

import { useState } from "react";

import { Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { type BillDetail, type BillList, billPayable, minorFrom, whole } from "@/lib/company/accounting";
import { put } from "@/lib/i18n/accounting-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { minorToInput } from "@/lib/i18n/money.mjs";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";

import {
  AccountOptions,
  box,
  Check,
  DateInput,
  Field,
  Money,
  MoneyInput,
  NoteLine,
  PaperInput,
  TextInput,
  tall,
  useAccountingSend,
} from "../accounting-parts";

type Line = { key: string; accountId: string; description: string; amount: string };

const amountText = (minor: number) => (minor === 0 ? "" : minorToInput(minor, "EGP"));

/**
 * Enters a bill or changes a draft. VAT and the deduction are typed from the paper: the app fills in no rate. "Save and
 * send" saves the bill, adds its paper and sends it, so the Accountant presses one button.
 */
export function BillForm({
  locale,
  list,
  bill,
  onDone,
}: {
  locale: DashboardLocale;
  list: BillList;
  bill: BillDetail | null;
  onDone: (billId: string | null) => void;
}) {
  const { copy, busy, note, setNote, send, addPaper, refresh } = useAccountingSend(locale);
  const words = copy.bills;
  const places = list.places.filter((place) => place.active || place.id === bill?.placeId);
  const [id] = useState(() => bill?.id ?? crypto.randomUUID());
  // What the server holds: a send that stopped half way goes on from there and does not enter the bill twice.
  const [version, setVersion] = useState(bill?.recordVersion ?? 0);
  const [paperAdded, setPaperAdded] = useState((bill?.files.length ?? 0) > 0);
  const [kind, setKind] = useState(bill?.kind ?? "supplier");
  const [placeId, setPlaceId] = useState(bill ? (bill.placeId ?? "office") : (places[0]?.id ?? "office"));
  const [supplierName, setSupplierName] = useState(bill?.supplierName ?? "");
  const [taxNumber, setTaxNumber] = useState(bill?.taxNumber ?? "");
  const [billNumber, setBillNumber] = useState(bill?.billNumber ?? "");
  const [billDate, setBillDate] = useState(bill?.billDate ?? list.today);
  const [dueDate, setDueDate] = useState(bill?.dueDate ?? list.today);
  const [vat, setVat] = useState(amountText(bill?.vatMinor ?? 0));
  const [deduction, setDeduction] = useState(amountText(bill?.deductionMinor ?? 0));
  const [asOrdered, setAsOrdered] = useState(bill?.asOrdered ?? false);
  const [hasArrived, setHasArrived] = useState(bill?.hasArrived ?? false);
  const [checkNote, setCheckNote] = useState(bill?.checkNote ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [lines, setLines] = useState<Line[]>(
    () =>
      bill?.lines.map((line) => ({
        key: crypto.randomUUID(),
        accountId: line.accountId,
        description: line.description,
        amount: amountText(line.amountMinor),
      })) ?? [{ key: "first", accountId: "", description: "", amount: "" }],
  );

  const wages = kind === "wages";
  const accounts = list.accounts.filter((account) => (account.costLine === "office") === (placeId === "office"));
  // A line keeps its account only while the account fits the chosen place.
  const accountOf = (line: Line) =>
    accounts.find((account) => account.id === line.accountId)?.id ??
    accounts.find((account) => account.costLine === (wages ? "labour" : "materials"))?.id ??
    accounts[0]?.id ??
    "";
  const amounts = lines.map((line) => minorFrom(line.amount));
  const vatMinor = wages || vat.trim() === "" ? 0 : minorFrom(vat);
  const deductionMinor = deduction.trim() === "" ? 0 : minorFrom(deduction);
  const known = amounts.every((amount) => amount !== null) && vatMinor !== null && deductionMinor !== null;
  const payable = known ? billPayable(amounts as number[], vatMinor, deductionMinor) : null;
  const change = (key: string, part: Partial<Line>) =>
    setLines((all) => all.map((line) => (line.key === key ? { ...line, ...part } : line)));

  async function submit(andSend: boolean) {
    if (payable === null || payable < 1 || amounts.some((amount) => !amount)) {
      return setNote({ tone: "bad", text: copy.checkAmount });
    }
    if (andSend && !wages && !file && !paperAdded) return setNote({ tone: "bad", text: words.paperNeeded });
    if (andSend && !wages && !(asOrdered && hasArrived) && !checkNote.trim()) {
      return setNote({ tone: "bad", text: words.checkNote });
    }
    const saved = await send(
      "/bills",
      "POST",
      {
        id,
        kind,
        placeId: placeId === "office" ? null : placeId,
        supplierName: wages ? null : supplierName.trim(),
        taxNumber: wages ? null : taxNumber.trim() || null,
        billNumber: wages ? null : billNumber.trim(),
        billDate,
        dueDate,
        lines: lines.map((line, index) => ({
          accountId: accountOf(line),
          description: line.description.trim(),
          amountMinor: amounts[index],
        })),
        vatMinor,
        deductionMinor,
        asOrdered: !wages && asOrdered,
        hasArrived: !wages && hasArrived,
        checkNote: checkNote.trim() || null,
        recordVersion: version,
      },
      { more: true },
    );
    if (saved.status !== "saved") return;
    setVersion(saved.data.recordVersion);
    if (file) {
      if (!(await addPaper("bill", id, file, { more: true }))) return refresh();
      setPaperAdded(true);
      setFile(null);
    }
    if (andSend) {
      const sent = await send(`/bills/${id}/send`, "POST", { recordVersion: saved.data.recordVersion, reason: null });
      if (sent.status !== "saved") return refresh();
    } else {
      refresh();
    }
    onDone(id);
  }

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        const button = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
        void submit(button?.value === "send");
      }}
    >
      <div className="grid gap-3 md:grid-cols-3">
        <Field label={words.kind}>
          <select
            className={box}
            value={kind}
            onChange={(event) => setKind(event.target.value === "wages" ? "wages" : "supplier")}
          >
            <option value="supplier">{words.supplier}</option>
            <option value="wages">{words.wages}</option>
          </select>
        </Field>
        <Field label={copy.project}>
          <select className={box} value={placeId} onChange={(event) => setPlaceId(event.target.value)}>
            {places.map((place) => (
              <option key={place.id} value={place.id}>
                {oneLanguage(place.label, locale)}
              </option>
            ))}
            <option value="office">{copy.office}</option>
          </select>
        </Field>
        {wages ? null : (
          <Field label={words.supplierName}>
            <TextInput value={supplierName} max={160} required onChange={setSupplierName} />
          </Field>
        )}
        {wages ? null : (
          <Field label={words.number}>
            <TextInput value={billNumber} max={60} required dir="ltr" onChange={setBillNumber} />
          </Field>
        )}
        {wages ? null : (
          <Field label={words.taxNumber} help={copy.optional}>
            <TextInput value={taxNumber} max={40} dir="ltr" onChange={setTaxNumber} />
          </Field>
        )}
        <Field label={wages ? copy.date : words.billDate}>
          <DateInput value={billDate} max={list.today} onChange={setBillDate} />
        </Field>
        <Field label={words.dueDate}>
          <DateInput value={dueDate} min={billDate} onChange={setDueDate} />
        </Field>
      </div>

      <ul className="flex flex-col gap-3">
        {lines.map((line, index) => (
          <li key={line.key} className="grid items-end gap-3 rounded-lg border p-3 md:grid-cols-[2fr_1.5fr_1fr_auto]">
            <Field label={words.item}>
              <TextInput
                value={line.description}
                max={200}
                required
                onChange={(description) => change(line.key, { description })}
              />
            </Field>
            <Field label={words.account}>
              <select
                className={box}
                value={accountOf(line)}
                onChange={(event) => change(line.key, { accountId: event.target.value })}
              >
                <AccountOptions accounts={accounts} locale={locale} />
              </select>
            </Field>
            <Field label={copy.amount}>
              <MoneyInput
                copy={copy}
                value={line.amount}
                required
                onChange={(amount) => change(line.key, { amount })}
              />
            </Field>
            {lines.length > 1 ? (
              <Button
                type="button"
                variant="ghost"
                className="size-11"
                aria-label={put(words.removeLine, { number: whole(index + 1, locale) })}
                onClick={() => setLines((all) => all.filter((one) => one.key !== line.key))}
              >
                <Trash2 aria-hidden="true" />
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {lines.length < 20 ? (
        <div>
          <Button
            type="button"
            variant="outline"
            className={tall}
            onClick={() =>
              setLines((all) => [
                ...all,
                { key: crypto.randomUUID(), accountId: all.at(-1)?.accountId ?? "", description: "", amount: "" },
              ])
            }
          >
            {words.addLine}
          </Button>
        </div>
      ) : null}

      <div className="grid gap-3 md:grid-cols-3">
        {wages ? null : (
          <Field label={words.vat}>
            <MoneyInput copy={copy} value={vat} onChange={setVat} />
          </Field>
        )}
        <Field label={words.deduction}>
          <MoneyInput copy={copy} value={deduction} onChange={setDeduction} />
        </Field>
        <div className="text-sm">
          <p className="font-medium">{wages ? words.payableWages : words.payable}</p>
          <p className="mt-2 text-lg font-semibold">
            <Money minor={payable} locale={locale} /> {copy.amountUnit}
          </p>
        </div>
      </div>
      <p className="text-muted-foreground -mt-2 text-xs">{words.typedHelp}</p>

      <Field label={copy.paper} help={wages ? copy.optional : paperAdded ? undefined : words.paperNeeded}>
        <PaperInput onChange={setFile} />
      </Field>
      {wages ? null : (
        <div>
          <Check label={words.asOrdered} checked={asOrdered} onChange={setAsOrdered} />
          <Check label={words.hasArrived} checked={hasArrived} onChange={setHasArrived} />
          {asOrdered && hasArrived ? null : (
            <Field label={words.checkNote}>
              <TextInput value={checkNote} max={300} onChange={setCheckNote} />
            </Field>
          )}
        </div>
      )}
      <NoteLine note={note} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" value="send" className={tall} disabled={busy}>
          {busy ? copy.saving : words.saveAndSend}
        </Button>
        <Button type="submit" value="draft" variant="outline" className={tall} disabled={busy}>
          {words.saveDraft}
        </Button>
        <Button type="button" variant="ghost" className={tall} disabled={busy} onClick={() => onDone(null)}>
          {copy.cancel}
        </Button>
      </div>
    </form>
  );
}
