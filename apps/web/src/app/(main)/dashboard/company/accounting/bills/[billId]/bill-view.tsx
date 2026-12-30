"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { PageSection } from "@/components/app/page-frame";
import { Button } from "@/components/ui/button";
import {
  type BillDetail,
  type BillList,
  type BillPayment,
  day,
  minorFrom,
  moment,
  nameOf,
} from "@/lib/company/accounting";
import { accountingCopy, put } from "@/lib/i18n/accounting-copy";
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
  PaperInput,
  PaperLinks,
  placeLabel,
  ReasonStep,
  TextInput,
  tall,
  useAccountingSend,
} from "../../accounting-parts";
import { BillForm } from "../bill-form";
import { BillStatus } from "../bill-status";

type Props = { locale: DashboardLocale; bill: BillDetail; list: BillList };

function PayForm({
  locale,
  bill,
  today,
  onDone,
}: Pick<Props, "locale" | "bill"> & { today: string; onDone: () => void }) {
  const { copy, busy, note, setNote, send, addPaper, refresh } = useAccountingSend(locale);
  const [id] = useState(() => crypto.randomUUID());
  const [paidOn, setPaidOn] = useState(today);
  const [amount, setAmount] = useState(minorToInput(bill.leftMinor - bill.chequeMinor, "EGP"));
  const [method, setMethod] = useState("transfer");
  const [dueOn, setDueOn] = useState("");
  const [reference, setReference] = useState("");
  const [file, setFile] = useState<File | null>(null);

  async function submit() {
    const amountMinor = minorFrom(amount);
    if (!amountMinor) return setNote({ tone: "bad", text: copy.checkAmount });
    const body = {
      id,
      paidOn,
      dueOn: method === "cheque" && dueOn > paidOn ? dueOn : null,
      amountMinor,
      method,
      reference: reference.trim() || null,
    };
    const sent = await send(`/bills/${bill.id}/payments`, "POST", body, { more: true });
    if (sent.status !== "saved") return;
    if (file && !(await addPaper("payment", id, file, { more: true }))) {
      setNote({ tone: "bad", text: copy.paperFailed });
      return refresh();
    }
    refresh();
    onDone();
  }

  return (
    <form
      className="flex flex-col gap-4 rounded-lg border p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="grid gap-3 md:grid-cols-2">
        <Field label={copy.amount}>
          <MoneyInput copy={copy} value={amount} required onChange={setAmount} />
        </Field>
        <Field label={copy.bills.paidOn}>
          <DateInput value={paidOn} max={today} onChange={setPaidOn} />
        </Field>
        <Field label={copy.bills.method}>
          <select className={box} value={method} onChange={(event) => setMethod(event.target.value)}>
            <option value="transfer">{copy.bills.transfer}</option>
            <option value="cheque">{copy.bills.cheque}</option>
          </select>
        </Field>
        {method === "cheque" ? (
          <Field label={copy.bills.chequeDate} help={copy.bills.chequeDateHelp}>
            <DateInput value={dueOn} min={paidOn} required={false} onChange={setDueOn} />
          </Field>
        ) : null}
        <Field label={copy.reference} help={copy.optional}>
          <TextInput value={reference} max={80} dir="ltr" onChange={setReference} />
        </Field>
        <Field label={copy.paper} help={copy.optional}>
          <PaperInput onChange={setFile} />
        </Field>
      </div>
      <NoteLine note={note} />
      <FormButtons copy={copy} busy={busy} onCancel={onDone} />
    </form>
  );
}

function Payment({ locale, payment, canUndo }: { locale: DashboardLocale; payment: BillPayment; canUndo: boolean }) {
  const { copy, busy, note, send } = useAccountingSend(locale);
  const words = copy.bills;
  return (
    <li className="flex flex-col gap-2 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <Money
          minor={payment.amountMinor}
          locale={locale}
          className={payment.cancelled ? "text-muted-foreground line-through" : "font-medium"}
        />
        <span>{day(payment.paidOn, locale)}</span>
        <span className="text-muted-foreground">
          {payment.dueOn
            ? put(words.chequeDated, { date: day(payment.dueOn, locale) })
            : payment.method === "cheque"
              ? words.cheque
              : words.transfer}
          {payment.reference ? (
            <>
              {" · "}
              <bdi dir="ltr">{payment.reference}</bdi>
            </>
          ) : null}
        </span>
        <PaperLinks copy={copy} files={payment.files} />
        {payment.cancelled ? (
          <span className="text-muted-foreground">
            {words.undone}: <bdi>{payment.cancelReason}</bdi>
          </span>
        ) : null}
      </div>
      {canUndo && !payment.cancelled ? (
        <ReasonStep
          copy={copy}
          busy={busy}
          label={words.undoPayment}
          onSend={(reason) => void send(`/bill-payments/${payment.id}/cancel`, "POST", { reason })}
        />
      ) : null}
      <NoteLine note={note} />
    </li>
  );
}

export function BillView({ locale, bill, list }: Props) {
  const copy = accountingCopy[locale];
  const words = copy.bills;
  const router = useRouter();
  const { busy, note, setNote, send, addPaper } = useAccountingSend(locale);
  const [editing, setEditing] = useState(false);
  const [paying, setPaying] = useState(false);
  const step = (name: string, reason: string | null) =>
    send(`/bills/${bill.id}/${name}`, "POST", { recordVersion: bill.recordVersion, reason });

  if (editing && bill.can.edit) {
    return (
      <PageSection title={words.edit}>
        <BillForm locale={locale} list={list} bill={bill} onDone={() => setEditing(false)} />
      </PageSection>
    );
  }
  const steps = bill.can.decide || bill.can.edit || bill.can.send || bill.can.cancel;
  return (
    <>
      <PageSection
        title={
          <span dir="auto">
            {bill.supplierName ?? words.wagesName}
            {bill.billNumber ? ` · ${bill.billNumber}` : ""}
          </span>
        }
        action={<BillStatus bill={bill} copy={copy} locale={locale} />}
      >
        <div className="flex flex-col gap-5">
          {bill.reason ? (
            <p className="border-warning bg-warning-bg rounded-md border-s-4 p-3 text-sm">
              {copy.reason}: <bdi>{bill.reason}</bdi>
            </p>
          ) : null}
          {bill.nobodyCanApprove ? (
            <p className="border-warning bg-warning-bg rounded-md border-s-4 p-3 text-sm">{words.nobody}</p>
          ) : null}
          <Facts>
            <Fact label={copy.project}>{placeLabel(list.places, bill.placeId, locale, copy)}</Fact>
            <Fact label={words.billDate}>{day(bill.billDate, locale)}</Fact>
            <Fact label={words.dueDate}>{day(bill.dueDate, locale)}</Fact>
            {bill.taxNumber ? (
              <Fact label={words.taxNumber}>
                <bdi dir="ltr">{bill.taxNumber}</bdi>
              </Fact>
            ) : null}
          </Facts>
          <div className="text-sm">
            <ul className="divide-y border-y">
              {bill.lines.map((line) => (
                <li key={`${line.accountId}-${line.description}`} className="flex justify-between gap-4 py-2">
                  <span className="min-w-0">
                    <bdi>{line.description}</bdi>
                    <span className="text-muted-foreground block text-xs">
                      {nameOf({ nameAr: line.accountNameAr, nameEn: line.accountNameEn }, locale)}
                    </span>
                  </span>
                  <Money minor={line.amountMinor} locale={locale} />
                </li>
              ))}
            </ul>
            <dl className="mt-2">
              {(
                [
                  [words.net, bill.netMinor, true],
                  [words.vat, bill.vatMinor, bill.kind === "supplier"],
                  [words.deduction, -bill.deductionMinor, bill.deductionMinor > 0],
                ] as const
              ).map(([label, minor, show]) =>
                show ? (
                  <div key={label} className="text-muted-foreground flex justify-between gap-4 py-1">
                    <dt>{label}</dt>
                    <dd>
                      <Money minor={minor} locale={locale} />
                    </dd>
                  </div>
                ) : null,
              )}
              <div className="flex justify-between gap-4 py-1 text-base font-semibold">
                <dt>{bill.kind === "wages" ? words.payableWages : words.payable}</dt>
                <dd>
                  <Money minor={bill.payableMinor} locale={locale} />
                </dd>
              </div>
            </dl>
          </div>
          {bill.kind === "supplier" ? (
            <ul className="flex flex-col gap-1 text-sm">
              {(
                [
                  [words.asOrdered, bill.asOrdered],
                  [words.hasArrived, bill.hasArrived],
                ] as const
              ).map(([label, yes]) => (
                <li key={label} className={yes ? "" : "text-warning font-medium"}>
                  <span aria-hidden="true">{yes ? "\u2713" : "\u2715"} </span>
                  <span className={yes ? "" : "line-through"}>{label}</span>
                </li>
              ))}
              {bill.checkNote ? (
                <li>
                  {copy.reason}: <bdi>{bill.checkNote}</bdi>
                </li>
              ) : null}
            </ul>
          ) : null}
          <div className="flex flex-wrap items-center gap-4 text-sm">
            {bill.files.length > 0 ? (
              <PaperLinks copy={copy} files={bill.files} />
            ) : (
              <span className="text-muted-foreground">{copy.noPaper}</span>
            )}
          </div>
          {bill.can.edit && bill.files.length < 5 ? (
            <Field label={words.addPaper}>
              <PaperInput onChange={(file) => file && void addPaper("bill", bill.id, file)} />
            </Field>
          ) : null}
          {bill.state === "waiting" && !bill.can.decide && (bill.isMine || bill.needsDirector) ? (
            <p className="text-muted-foreground text-sm">{bill.isMine ? words.ownBill : words.needsDirector}</p>
          ) : null}
          <NoteLine note={note} />
          {steps ? (
            <div className="flex flex-wrap gap-2">
              {bill.can.decide ? (
                <Button className={tall} disabled={busy} onClick={() => void step("approve", null)}>
                  {busy ? copy.saving : copy.approve}
                </Button>
              ) : null}
              {bill.can.send ? (
                <Button
                  className={tall}
                  disabled={busy}
                  onClick={() => {
                    if (bill.kind === "supplier" && bill.files.length === 0) {
                      return setNote({ tone: "bad", text: words.paperNeeded });
                    }
                    void step("send", null);
                  }}
                >
                  {busy ? copy.saving : words.send}
                </Button>
              ) : null}
              {bill.can.edit ? (
                <Button variant="outline" className={tall} disabled={busy} onClick={() => setEditing(true)}>
                  {copy.change}
                </Button>
              ) : null}
              {bill.can.decide ? (
                <ReasonStep
                  copy={copy}
                  busy={busy}
                  label={copy.sendBack}
                  onSend={(reason) => void step("send-back", reason)}
                />
              ) : null}
              {bill.can.cancel ? (
                <ReasonStep
                  copy={copy}
                  busy={busy}
                  label={words.cancelBill}
                  help={bill.state === "approved" ? words.cancelHelp : undefined}
                  onSend={(reason) => void step("cancel", reason)}
                />
              ) : null}
            </div>
          ) : null}
        </div>
      </PageSection>

      {bill.state === "approved" || bill.payments.length > 0 ? (
        <PageSection title={words.payments}>
          <div className="flex flex-col gap-4">
            <Facts>
              <Fact label={words.paid}>
                <Money minor={bill.paidMinor} locale={locale} />
              </Fact>
              <Fact label={words.left}>
                <Money minor={bill.leftMinor} locale={locale} />
              </Fact>
              {bill.chequeMinor > 0 ? (
                <Fact label={words.chequeGiven} help={words.chequeDateHelp}>
                  <Money minor={bill.chequeMinor} locale={locale} />
                </Fact>
              ) : null}
            </Facts>
            {bill.payments.length > 0 ? (
              <ul className="divide-y border-y">
                {bill.payments.map((payment) => (
                  <Payment key={payment.id} locale={locale} payment={payment} canUndo={list.canEnter} />
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground text-sm">{words.noPayments}</p>
            )}
            {paying && bill.can.pay ? (
              <PayForm locale={locale} bill={bill} today={list.today} onDone={() => setPaying(false)} />
            ) : bill.can.pay ? (
              <div>
                <Button className={tall} onClick={() => setPaying(true)}>
                  {words.recordPayment}
                </Button>
              </div>
            ) : null}
          </div>
        </PageSection>
      ) : null}

      <PageSection title={words.history}>
        <ol className="flex flex-col gap-2 text-sm">
          {bill.history.map((one) => (
            <li key={`${one.at}-${one.action}`}>
              <span className="font-medium">{words.actions[one.action] ?? one.action}</span>
              <span className="text-muted-foreground">
                {" · "}
                <bdi>{one.by}</bdi> · {moment(one.at, locale)}
              </span>
              {one.reason ? (
                <span className="block">
                  <bdi>{one.reason}</bdi>
                </span>
              ) : null}
            </li>
          ))}
        </ol>
      </PageSection>
      <div>
        <Button variant="ghost" className={tall} onClick={() => router.push("/dashboard/company/accounting/bills")}>
          {copy.tabs.bills}
        </Button>
      </div>
    </>
  );
}
