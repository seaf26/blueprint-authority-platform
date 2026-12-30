"use client";

import { type ReactNode, useState } from "react";

import { Fold } from "@/components/app/fold";
import { PageSection } from "@/components/app/page-frame";
import { StatusBadge, type StatusKey } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import {
  type BankItem,
  type BankLine,
  type BankPage,
  type BankStatement,
  day,
  moment,
  nameOf,
  whole,
} from "@/lib/company/accounting";
import { type AccountingCopy, accountingCopy, put } from "@/lib/i18n/accounting-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";

import {
  AccountOptions,
  box,
  Field,
  FormButtons,
  Money,
  NoteLine,
  ReasonStep,
  TextInput,
  tall,
  useAccountingSend,
} from "../accounting-parts";

type Sender = ReturnType<typeof useAccountingSend>;
const SHOWN = 50;
const TONES: Record<BankStatement["state"], StatusKey> = {
  matching: "pending",
  waiting: "in-review",
  confirmed: "approved",
};

function ItemText({ item, locale, copy }: { item: BankItem; locale: DashboardLocale; copy: AccountingCopy }) {
  const kind = item.kind === "opening" ? copy.bank.openingItem : (copy.file.kinds[item.kind] ?? item.kind);
  return (
    <span className="min-w-0 break-words">
      <span className="font-medium">
        <bdi>{item.party ?? kind}</bdi>
      </span>
      <span className="text-muted-foreground">
        {" · "}
        {day(item.on, locale)}
        {item.party ? ` · ${kind}` : ""}
        {item.reference ? (
          <>
            {" · "}
            <bdi dir="ltr">{item.reference}</bdi>
          </>
        ) : null}
        {item.place ? (
          <>
            {" · "}
            <bdi>{oneLanguage(item.place, locale)}</bdi>
          </>
        ) : null}
      </span>
    </span>
  );
}

function Side({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col rounded-lg border">
      <h3 className="border-b px-4 py-3 text-sm font-medium">{title}</h3>
      <dl className="flex grow flex-col text-sm">{children}</dl>
    </div>
  );
}
function SideRow({
  label,
  minor,
  locale,
  strong,
}: {
  label: ReactNode;
  minor: number;
  locale: DashboardLocale;
  strong?: boolean;
}) {
  return (
    <div
      className={`flex items-baseline justify-between gap-4 px-4 py-2 ${strong ? "mt-auto border-t text-base font-semibold" : ""}`}
    >
      <dt className="min-w-0">{label}</dt>
      <dd className="shrink-0">
        <Money minor={minor} locale={locale} />
      </dd>
    </div>
  );
}

/** The bank on one side, the books on the other: both must end on the same corrected balance. */
function Balances({ locale, statement }: { locale: DashboardLocale; statement: BankStatement }) {
  const copy = accountingCopy[locale];
  const words = copy.bank;
  const { figures, hidden } = statement;
  const even = figures.differenceMinor === 0;
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 md:grid-cols-2">
        <Side title={words.statement}>
          <SideRow label={words.closingOn} minor={figures.bankMinor} locale={locale} />
          {figures.waiting.length + hidden.waiting > 0 ? (
            <div className="text-muted-foreground px-4 pt-2 text-xs">{words.waitingItems}</div>
          ) : null}
          {figures.waiting.map((item) => (
            <SideRow
              key={item.key}
              label={<ItemText item={item} locale={locale} copy={copy} />}
              minor={item.amountMinor}
              locale={locale}
            />
          ))}
          {hidden.waiting > 0 ? (
            <SideRow
              label={`${words.otherProjects} (${whole(hidden.waiting, locale)})`}
              minor={hidden.waitingMinor}
              locale={locale}
            />
          ) : null}
          <SideRow label={words.corrected} minor={figures.correctedBankMinor} locale={locale} strong />
        </Side>
        <Side title={words.books}>
          <SideRow
            label={put(words.onDate, { date: day(statement.to, locale) })}
            minor={figures.bookMinor}
            locale={locale}
          />
          {figures.toEnterMinor !== 0 ? (
            <SideRow
              label={statement.state === "confirmed" ? words.enteredHere : words.toEnter}
              minor={figures.toEnterMinor}
              locale={locale}
            />
          ) : null}
          {figures.earlyMinor !== 0 ? <SideRow label={words.early} minor={figures.earlyMinor} locale={locale} /> : null}
          <SideRow label={words.corrected} minor={figures.correctedBookMinor} locale={locale} strong />
        </Side>
      </div>
      <div
        className={`rounded-md border-s-4 p-3 text-sm font-medium ${even && figures.openLines === 0 ? "border-success bg-success-bg" : "border-warning bg-warning-bg"}`}
      >
        <p>
          {words.difference}: <Money minor={figures.differenceMinor} locale={locale} />
        </p>
        {figures.openLines > 0 ? (
          <p className="font-normal">
            {put(words.openLines, { count: whole(figures.openLines, locale) })} ·{" "}
            <Money minor={figures.openMinor} locale={locale} />
          </p>
        ) : null}
      </div>
    </div>
  );
}

const digits = (text: string) => text.toLowerCase().replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660));

/** Pairs a line with recorded payments, or names the account it belongs on. */
function AnswerForm({
  locale,
  data,
  statement,
  line,
  sender,
  onDone,
}: {
  locale: DashboardLocale;
  data: BankPage;
  statement: BankStatement;
  line: BankLine;
  sender: Sender;
  onDone: () => void;
}) {
  const { copy, busy, note, setNote, send } = sender;
  const words = copy.bank;
  const same = statement.free.filter((item) => item.amountMinor === line.amountMinor);
  const [mode, setMode] = useState<"pair" | "enter">(same.length > 0 ? "pair" : "enter");
  const [search, setSearch] = useState("");
  const [keys, setKeys] = useState<string[]>([]);
  const [accountId, setAccountId] = useState("");
  const [text, setText] = useState("");
  const total = statement.free
    .filter((item) => keys.includes(item.key))
    .reduce((sum, item) => sum + item.amountMinor, 0);
  const wanted = digits(search.trim());
  const away = (item: BankItem) => Math.abs(new Date(item.on).getTime() - new Date(line.on).getTime());
  const shown = statement.free
    .filter(
      (item) =>
        keys.includes(item.key) ||
        (wanted
          ? digits(`${item.party ?? ""} ${item.reference ?? ""}`).includes(wanted)
          : Math.sign(item.amountMinor) === Math.sign(line.amountMinor)),
    )
    .sort(
      (a, b) =>
        Number(b.amountMinor === line.amountMinor) - Number(a.amountMinor === line.amountMinor) || away(a) - away(b),
    )
    .slice(0, SHOWN);
  const sortOut = data.accounts.find((account) => account.id === accountId)?.key === "bank-other";

  async function submit() {
    if (mode === "pair" && total !== line.amountMinor) return setNote({ tone: "bad", text: words.pairHelp });
    const sent = await send(`/bank-lines/${line.id}`, "PUT", {
      bookKeys: mode === "pair" ? keys : [],
      accountId: mode === "enter" ? accountId : null,
      note: mode === "enter" ? text.trim() || null : null,
      recordVersion: statement.recordVersion,
    });
    if (sent.status === "saved") onDone();
  }

  return (
    <form
      className="bg-muted/30 flex flex-col gap-4 rounded-lg border p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="flex flex-wrap gap-1">
        {(["pair", "enter"] as const).map((value) => (
          <Button
            key={value}
            type="button"
            variant={mode === value ? "secondary" : "ghost"}
            className={tall}
            aria-pressed={mode === value}
            onClick={() => setMode(value)}
          >
            {value === "pair" ? words.pairWith : words.notEntered}
          </Button>
        ))}
      </div>
      {mode === "pair" ? (
        <>
          <p className="text-muted-foreground text-xs">{words.pairHelp}</p>
          <Field label={words.search}>
            <TextInput value={search} max={80} onChange={setSearch} />
          </Field>
          <ul className="max-h-80 divide-y overflow-y-auto rounded-lg border bg-background">
            {shown.length === 0 ? <li className="text-muted-foreground p-3 text-sm">{words.noItems}</li> : null}
            {shown.map((item) => (
              <li key={item.key}>
                <label className="flex min-h-11 cursor-pointer items-start gap-3 p-3 text-sm">
                  <input
                    type="checkbox"
                    className="accent-primary mt-0.5 size-5 shrink-0"
                    checked={keys.includes(item.key)}
                    onChange={(event) =>
                      setKeys((all) =>
                        event.target.checked ? [...all, item.key] : all.filter((key) => key !== item.key),
                      )
                    }
                  />
                  <span className="min-w-0 grow">
                    <ItemText item={item} locale={locale} copy={copy} />
                  </span>
                  <Money minor={item.amountMinor} locale={locale} className="shrink-0" />
                </label>
              </li>
            ))}
          </ul>
          <p className={`text-sm font-medium ${total === line.amountMinor ? "text-success" : ""}`} aria-live="polite">
            {words.chosen}: <Money minor={total} locale={locale} /> / <Money minor={line.amountMinor} locale={locale} />
          </p>
        </>
      ) : (
        <>
          <p className="text-muted-foreground text-xs">{words.notEnteredHelp}</p>
          <div className="grid gap-3 md:grid-cols-2">
            <Field label={words.enterOn}>
              <select className={box} required value={accountId} onChange={(event) => setAccountId(event.target.value)}>
                <option value="">{words.choose}</option>
                <AccountOptions accounts={data.accounts} locale={locale} />
              </select>
            </Field>
            <Field label={words.noteNeeded} help={sortOut ? undefined : copy.optional}>
              <TextInput value={text} max={160} required={sortOut} onChange={setText} />
            </Field>
          </div>
        </>
      )}
      <NoteLine note={note} />
      <FormButtons copy={copy} busy={busy} onCancel={onDone} />
    </form>
  );
}

function Line({
  locale,
  data,
  statement,
  line,
}: {
  locale: DashboardLocale;
  data: BankPage;
  statement: BankStatement;
  line: BankLine;
}) {
  const sender = useAccountingSend(locale);
  const { copy, busy, note, send } = sender;
  const words = copy.bank;
  const [open, setOpen] = useState(false);
  const answered = line.paired.length > 0 || line.entered !== null;
  const hint = line.suggestion;
  const suggested = hint?.key ? (statement.free.find((item) => item.key === hint.key) ?? null) : null;
  const accept = (key: string) =>
    send(`/bank-statements/${statement.id}/accept`, "POST", {
      pairs: [{ lineId: line.id, bookKey: key }],
      recordVersion: statement.recordVersion,
    });
  const clear = () =>
    send(`/bank-lines/${line.id}`, "PUT", {
      bookKeys: [],
      accountId: null,
      note: null,
      recordVersion: statement.recordVersion,
    });
  return (
    <li className="flex flex-col gap-3 py-4 text-sm">
      <div className="flex items-start justify-between gap-4">
        <span className="min-w-0 break-words">
          <span className="text-muted-foreground">{day(line.on, locale)}</span>
          <span className="block font-medium">
            <bdi>{line.description ?? line.reference ?? "—"}</bdi>
          </span>
          {line.description && line.reference ? (
            <bdi dir="ltr" className="text-muted-foreground text-xs">
              {line.reference}
            </bdi>
          ) : null}
        </span>
        <Money minor={line.amountMinor} locale={locale} className="shrink-0 text-base font-semibold" />
      </div>
      {line.paired.length > 0 ? (
        <div>
          <span className="text-success font-medium">✓ {words.pairedWith}</span>
          <ul className="mt-1 flex flex-col gap-1">
            {line.paired.map((item) => (
              <li key={item.key} className="flex justify-between gap-4">
                <ItemText item={item} locale={locale} copy={copy} />
                {line.paired.length > 1 ? <Money minor={item.amountMinor} locale={locale} /> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {line.entered ? (
        <p>
          <span className="text-success font-medium">
            ✓ {statement.state === "confirmed" ? words.wasEnteredOn : words.enteredOn}
          </span>{" "}
          {nameOf(line.entered, locale)}
          {line.entered.note ? (
            <span className="text-muted-foreground">
              {" · "}
              <bdi>{line.entered.note}</bdi>
            </span>
          ) : null}
        </p>
      ) : null}
      {!statement.canKeep ? null : answered ? (
        <div>
          <Button variant="outline" className={tall} disabled={busy} onClick={() => void clear()}>
            {words.openAgain}
          </Button>
        </div>
      ) : open ? (
        <AnswerForm
          locale={locale}
          data={data}
          statement={statement}
          line={line}
          sender={sender}
          onDone={() => setOpen(false)}
        />
      ) : (
        <>
          {suggested ? (
            <p>
              <span className="text-muted-foreground">{words.suggested}: </span>
              <ItemText item={suggested} locale={locale} copy={copy} />
              <span className={`block text-xs font-medium ${hint?.sure ? "text-success" : "text-warning"}`}>
                {hint?.sure ? words.sure : words.maybe}
              </span>
            </p>
          ) : (
            <p className="text-muted-foreground">
              {hint && hint.choices > 1 ? put(words.several, { count: whole(hint.choices, locale) }) : words.noMatch}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {suggested ? (
              <Button className={tall} disabled={busy} onClick={() => void accept(suggested.key)}>
                {busy ? copy.saving : words.accept}
              </Button>
            ) : null}
            <Button variant="outline" className={tall} disabled={busy} onClick={() => setOpen(true)}>
              {suggested ? words.other : words.choose}
            </Button>
          </div>
        </>
      )}
      {open ? null : <NoteLine note={note?.tone === "bad" ? note : null} />}
    </li>
  );
}

function Lines({
  locale,
  data,
  statement,
  lines,
}: {
  locale: DashboardLocale;
  data: BankPage;
  statement: BankStatement;
  lines: BankLine[];
}) {
  const [shown, setShown] = useState(SHOWN);
  const copy = accountingCopy[locale];
  return (
    <>
      <ul className="divide-y">
        {lines.slice(0, shown).map((line) => (
          <Line key={line.id} locale={locale} data={data} statement={statement} line={line} />
        ))}
      </ul>
      {lines.length > shown ? (
        <div>
          <Button variant="outline" className={tall} onClick={() => setShown(lines.length)}>
            {copy.bills.filterAll} ({whole(lines.length, locale)})
          </Button>
        </div>
      ) : null}
    </>
  );
}

function Steps({ statement, sender }: { statement: BankStatement; sender: Sender }) {
  const { copy, busy, send } = sender;
  const words = copy.bank;
  const { figures } = statement;
  const [removing, setRemoving] = useState(false);
  const step = (name: string, correctedMinor: number | null, reason: string | null) =>
    send(`/bank-statements/${statement.id}/${name}`, "POST", {
      recordVersion: statement.recordVersion,
      correctedMinor,
      reason,
    });
  const even = figures.differenceMinor === 0 && figures.openLines === 0;
  if (statement.canConfirm) {
    return (
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          <Button
            className={tall}
            disabled={busy || !even}
            onClick={() => void step("confirm", figures.correctedBankMinor, null)}
          >
            {busy ? copy.saving : statement.lines.some((line) => line.entered) ? words.confirmEnter : words.confirm}
          </Button>
          <ReasonStep
            copy={copy}
            busy={busy}
            label={copy.sendBack}
            onSend={(reason) => void step("send-back", null, reason)}
          />
        </div>
        <p className="text-muted-foreground text-xs">{words.confirmHelp}</p>
      </div>
    );
  }
  if (!statement.canKeep) return null;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <Button
          className={tall}
          disabled={busy || !even}
          onClick={() => void step("send", figures.correctedBankMinor, null)}
        >
          {busy ? copy.saving : words.send}
        </Button>
        {removing ? null : (
          <Button variant="outline" className={tall} disabled={busy} onClick={() => setRemoving(true)}>
            {words.remove}
          </Button>
        )}
      </div>
      <p className="text-muted-foreground text-xs">{words.sendHelp}</p>
      {removing ? (
        <div className="flex flex-col gap-3 rounded-lg border p-4">
          <p className="text-sm">{words.removeHelp}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="destructive"
              className={tall}
              disabled={busy}
              onClick={() => void step("remove", null, null)}
            >
              {words.removeYes}
            </Button>
            <Button variant="outline" className={tall} disabled={busy} onClick={() => setRemoving(false)}>
              {copy.cancel}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function StatementView({
  locale,
  data,
  statement,
}: {
  locale: DashboardLocale;
  data: BankPage;
  statement: BankStatement;
}) {
  const sender = useAccountingSend(locale);
  const { copy, busy, note, send } = sender;
  const words = copy.bank;
  const isOpen = (line: BankLine) => line.paired.length === 0 && line.entered === null;
  const open = statement.lines.filter(isOpen);
  const answered = statement.lines.filter((line) => !isOpen(line));
  const sure = open.flatMap((line) =>
    line.suggestion?.sure && line.suggestion.key ? [{ lineId: line.id, bookKey: line.suggestion.key }] : [],
  );
  const confirmed = statement.state === "confirmed" ? data.statements.find((one) => one.id === statement.id) : null;
  const people = [
    statement.importedBy ? put(words.uploadedBy, { name: statement.importedBy }) : null,
    statement.sentBy && statement.state !== "matching" ? put(words.sentBy, { name: statement.sentBy }) : null,
    confirmed
      ? put(words.confirmedBy, { name: confirmed.confirmedBy ?? "—", when: moment(confirmed.confirmedAt, locale) })
      : null,
  ].filter(Boolean);
  const account = data.bank
    ? [data.bank.name, data.bank.lastDigits ? put(words.account, { digits: data.bank.lastDigits }) : null].filter(
        Boolean,
      )
    : [];
  return (
    <>
      <PageSection
        title={put(words.onDate, { date: day(statement.to, locale) })}
        action={<StatusBadge status={TONES[statement.state]}>{words.states[statement.state]}</StatusBadge>}
      >
        <div className="flex flex-col gap-5">
          <p className="text-muted-foreground text-sm">
            {[...account, ...people].map((part, index) => (
              <span key={part}>
                {index > 0 ? " · " : ""}
                {index === 0 && data.bank?.name ? <bdi>{part}</bdi> : part}
              </span>
            ))}
          </p>
          {statement.reason && statement.state === "matching" ? (
            <p className="border-warning bg-warning-bg rounded-md border-s-4 p-3 text-sm">
              {copy.reason}: <bdi>{statement.reason}</bdi>
            </p>
          ) : null}
          <Balances locale={locale} statement={statement} />
          {statement.nobodyCanConfirm ? (
            <p className="border-warning bg-warning-bg rounded-md border-s-4 p-3 text-sm">{words.nobody}</p>
          ) : statement.isMine ? (
            <p className="text-muted-foreground text-sm">{words.mine}</p>
          ) : null}
          <NoteLine note={note} />
          <Steps statement={statement} sender={sender} />
        </div>
      </PageSection>
      <PageSection title={words.linesTitle}>
        <div className="flex flex-col gap-4">
          {statement.canKeep ? (
            <>
              {open.length === 0 ? <p className="text-success text-sm font-medium">✓ {words.allAnswered}</p> : null}
              {sure.length > 1 ? (
                <div>
                  <Button
                    className={tall}
                    disabled={busy}
                    onClick={() =>
                      void send(`/bank-statements/${statement.id}/accept`, "POST", {
                        pairs: sure,
                        recordVersion: statement.recordVersion,
                      })
                    }
                  >
                    {busy ? copy.saving : put(words.acceptAll, { count: whole(sure.length, locale) })}
                  </Button>
                </div>
              ) : null}
              <Lines locale={locale} data={data} statement={statement} lines={open} />
              {answered.length > 0 ? (
                <Fold title={put(words.answered, { count: whole(answered.length, locale) })}>
                  <Lines locale={locale} data={data} statement={statement} lines={answered} />
                </Fold>
              ) : null}
            </>
          ) : (
            <Lines locale={locale} data={data} statement={statement} lines={statement.lines} />
          )}
          {statement.hidden.lines > 0 ? (
            <p className="text-muted-foreground text-sm">
              {put(words.hiddenLines, { count: whole(statement.hidden.lines, locale) })} ·{" "}
              <Money minor={statement.hidden.linesMinor} locale={locale} />
            </p>
          ) : null}
        </div>
      </PageSection>
    </>
  );
}
