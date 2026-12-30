"use client";

import { useMemo, useState } from "react";

import { PageSection } from "@/components/app/page-frame";
import { Button } from "@/components/ui/button";
import { type BankCheck, type BankPage, day, minorFrom, sendAccounting, whole } from "@/lib/company/accounting";
import {
  columnChoices,
  dateOrder,
  findColumns,
  readCsv,
  readStatement,
  STATEMENT_FIELDS,
  STATEMENT_MAX_BYTES,
  type StatementCell,
  type StatementColumns,
  type StatementField,
  type StatementRow,
  statementGap,
} from "@/lib/company/bank-statement.mjs";
import { detectSpreadsheetBytes } from "@/lib/files/spreadsheet-preview.mjs";
import { type AccountingCopy, accountingCopy, accountingError, put } from "@/lib/i18n/accounting-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { minorToInput } from "@/lib/i18n/money.mjs";

import {
  box,
  Check,
  DateInput,
  Field,
  Money,
  MoneyInput,
  type Note,
  NoteLine,
  tall,
  useAccountingSend,
} from "../accounting-parts";

type Cells = StatementCell[][];
type Fix = { on: string; amount: string; out: boolean; skip: boolean };
type Reading = { rows: Cells; headerRow: number; columns: StatementColumns; monthFirst: boolean };
const SHOWN = 100;

/** The rows of the chosen file: the first sheet that has the titles of a statement, or the first sheet with rows. */
async function openFile(file: File): Promise<Cells | "oldExcel" | "badFile"> {
  if (file.size > STATEMENT_MAX_BYTES) return "badFile";
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = detectSpreadsheetBytes(bytes);
  if (kind === "xls") return "oldExcel";
  if (kind === "xlsx") {
    const { default: readExcelFile } = await import("read-excel-file/browser");
    const sheets = (await readExcelFile(file)) as unknown as { data: Cells }[];
    const filled = sheets.map((sheet) => sheet.data).filter((rows) => rows.length > 0);
    return filled.find((rows) => findColumns(rows).headerRow >= 0) ?? filled[0] ?? "badFile";
  }
  // A PDF or a picture is not a text file.
  if (bytes.subarray(0, 4096).includes(0) && !(bytes[0] === 0xff && bytes[1] === 0xfe)) return "badFile";
  if (new TextDecoder("latin1").decode(bytes.subarray(0, 5)) === "%PDF-") return "badFile";
  return readCsv(bytes);
}

const signedInput = (minor: number | null) => (minor === null ? "" : minorToInput(minor, "EGP"));
/** A balance may be below zero. */
const signedMinor = (text: string) => {
  const typed = text.trim().replace(/[−–]/g, "-");
  const minor = minorFrom(typed.replace(/^-/, ""));
  return minor === null || minor === 0 ? minor : typed.startsWith("-") ? -minor : minor;
};

function Columns({
  copy,
  locale,
  reading,
  onChange,
}: {
  copy: AccountingCopy;
  locale: DashboardLocale;
  reading: Reading;
  onChange: (reading: Reading) => void;
}) {
  const words = copy.bank;
  const choices = columnChoices(reading.rows, reading.headerRow);
  const dates =
    reading.columns.on === undefined
      ? null
      : dateOrder(reading.rows.slice(reading.headerRow + 1).map((row) => row[reading.columns.on ?? 0]));
  const set = (field: StatementField, value: string) => {
    const columns = { ...reading.columns };
    if (value === "") delete columns[field];
    else columns[field] = Number(value);
    const on = columns.on;
    const order =
      field === "on" && on !== undefined
        ? dateOrder(reading.rows.slice(reading.headerRow + 1).map((row) => row[on])).monthFirst
        : reading.monthFirst;
    onChange({ ...reading, columns, monthFirst: order });
  };
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="text-sm font-medium">{words.columns}</legend>
      <p className="text-muted-foreground text-xs">{words.columnsHelp}</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {STATEMENT_FIELDS.map((field) => (
          <Field key={field} label={words.fields[field]}>
            <select
              className={box}
              value={reading.columns[field] ?? ""}
              onChange={(event) => set(field, event.target.value)}
            >
              <option value="">{words.none}</option>
              {choices.map(({ index, title }) => (
                <option key={index} value={index}>
                  {title ?? put(words.column, { number: whole(index + 1, locale) })}
                </option>
              ))}
            </select>
          </Field>
        ))}
        <Field label={words.dates}>
          <select
            className={box}
            value={reading.monthFirst ? "month" : "day"}
            onChange={(event) => onChange({ ...reading, monthFirst: event.target.value === "month" })}
          >
            <option value="day">{words.dayFirst}</option>
            <option value="month">{words.monthFirst}</option>
          </select>
        </Field>
      </div>
      {dates && !dates.sure ? (
        <p className="border-warning bg-warning-bg rounded-md border-s-4 p-3 text-sm">{words.datesUnsure}</p>
      ) : null}
    </fieldset>
  );
}

function RowText({ row }: { row: StatementRow }) {
  return (
    <span className="min-w-0 break-words">
      <bdi>{row.description}</bdi>
      {row.reference ? (
        <span className="text-muted-foreground">
          {row.description ? " · " : ""}
          <bdi dir="ltr">{row.reference}</bdi>
        </span>
      ) : null}
    </span>
  );
}

function DoubtfulRow({
  copy,
  locale,
  row,
  fix,
  max,
  onFix,
}: {
  copy: AccountingCopy;
  locale: DashboardLocale;
  row: StatementRow;
  fix: Fix;
  max: string;
  onFix: (fix: Fix) => void;
}) {
  const words = copy.bank;
  return (
    <li className="border-warning flex flex-col gap-3 rounded-lg border p-4 text-sm">
      <p className="flex flex-wrap gap-x-3">
        <span className="font-medium">{put(words.rowNumber, { number: whole(row.line, locale) })}</span>
        <span className="text-warning font-medium">
          {row.problems.map((problem) => words.problems[problem]).join(locale === "ar" ? "، " : ", ")}
        </span>
      </p>
      <RowText row={row} />
      {fix.skip ? null : (
        <div className="grid gap-3 md:grid-cols-3">
          <Field label={copy.date}>
            <DateInput value={fix.on} max={max} onChange={(on) => onFix({ ...fix, on })} />
          </Field>
          <Field label={words.direction}>
            <select
              className={box}
              value={fix.out ? "out" : "in"}
              onChange={(event) => onFix({ ...fix, out: event.target.value === "out" })}
            >
              <option value="out">{words.out}</option>
              <option value="in">{words.in}</option>
            </select>
          </Field>
          <Field label={copy.amount}>
            <MoneyInput copy={copy} value={fix.amount} onChange={(amount) => onFix({ ...fix, amount })} />
          </Field>
        </div>
      )}
      <Check label={words.leaveOut} checked={fix.skip} onChange={(skip) => onFix({ ...fix, skip })} />
    </li>
  );
}

const fixOf = (row: StatementRow): Fix => ({
  on: row.on ?? "",
  amount: row.amountMinor === null ? "" : minorToInput(Math.abs(row.amountMinor), "EGP"),
  out: (row.amountMinor ?? -1) < 0,
  skip: false,
});

function Preview({
  locale,
  data,
  reading,
  onChange,
  onDone,
}: {
  locale: DashboardLocale;
  data: BankPage;
  reading: Reading;
  onChange: (reading: Reading) => void;
  onDone: () => void;
}) {
  const { copy, busy, note, setNote, send } = useAccountingSend(locale);
  const words = copy.bank;
  const read = useMemo(() => readStatement(reading.rows, reading), [reading]);
  const ready = read.status === "ready" ? read : null;
  const [id] = useState(() => crypto.randomUUID());
  const [fixes, setFixes] = useState<Record<number, Fix>>({});
  const [typed, setTyped] = useState<{ opening?: string; closing?: string; from?: string; to?: string }>({});
  const [checked, setChecked] = useState<BankCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const [all, setAll] = useState(false);

  const doubtful = ready?.rows.filter((row) => row.problems.length > 0) ?? [];
  const rows = (ready?.rows ?? [])
    .filter((row) => !fixes[row.line]?.skip)
    .map((row) => {
      const fix = fixes[row.line];
      if (!fix) return row;
      const minor = minorFrom(fix.amount);
      return { ...row, on: fix.on || null, amountMinor: minor ? (fix.out ? -minor : minor) : null };
    });
  const days = rows
    .map((row) => row.on)
    .filter((on) => on !== null)
    .sort();
  const opening = typed.opening ?? signedInput(ready?.openingMinor ?? null);
  const closing = typed.closing ?? signedInput(ready?.closingMinor ?? null);
  const from = typed.from ?? days[0] ?? "";
  const to = typed.to ?? days.at(-1) ?? "";
  const openingMinor = signedMinor(opening);
  const closingMinor = signedMinor(closing);
  const gap = statementGap(openingMinor, closingMinor, rows);
  const complete = rows.length > 0 && gap === 0 && rows.every((row) => row.on !== null) && from !== "" && to !== "";
  const body = () => ({
    id,
    fromDate: from,
    toDate: to,
    openingMinor,
    closingMinor,
    lines: rows.map((row) => ({
      on: row.on,
      description: row.description,
      reference: row.reference,
      amountMinor: row.amountMinor,
    })),
  });

  async function check() {
    setChecking(true);
    setNote(null);
    const sent = await sendAccounting<BankCheck>("/bank-statements/check", "POST", body());
    setChecking(false);
    if (sent.status === "saved") return setChecked(sent.data);
    setNote({ tone: "bad", text: sent.status === "offline" ? copy.needsSignal : accountingError(copy, sent.code) });
  }
  async function save() {
    const sent = await send("/bank-statements", "POST", body());
    if (sent.status === "saved") onDone();
    else setChecked(null);
  }
  /** Any change needs a new check before saving. */
  const touch = (change: () => void) => {
    setChecked(null);
    change();
  };
  const problem =
    read.status === "columns"
      ? words.columnsNeeded
      : read.status === "empty"
        ? words.emptyFile
        : read.status === "tooMany"
          ? words.tooMany
          : null;
  return (
    <div className="flex flex-col gap-6">
      <Columns
        copy={copy}
        locale={locale}
        reading={reading}
        onChange={(next) =>
          touch(() => {
            setFixes({});
            setTyped({});
            onChange(next);
          })
        }
      />
      {problem ? (
        <p role="alert" className="border-warning bg-warning-bg rounded-md border-s-4 p-3 text-sm">
          {problem}
        </p>
      ) : null}
      {ready ? (
        <>
          {doubtful.length > 0 ? (
            <section className="flex flex-col gap-3">
              <h3 className="text-sm font-medium">
                {words.doubtful} ({whole(doubtful.length, locale)})
              </h3>
              <p className="text-muted-foreground text-xs">{words.doubtfulHelp}</p>
              <ul className="flex flex-col gap-3">
                {doubtful.map((row) => (
                  <DoubtfulRow
                    key={row.line}
                    copy={copy}
                    locale={locale}
                    row={row}
                    max={data.today}
                    fix={fixes[row.line] ?? fixOf(row)}
                    onFix={(fix) => touch(() => setFixes((old) => ({ ...old, [row.line]: fix })))}
                  />
                ))}
              </ul>
            </section>
          ) : null}
          <section className="flex flex-col gap-3">
            <h3 className="text-sm font-medium">
              {words.rows} · {put(words.rowsCount, { count: whole(rows.length, locale) })}
            </h3>
            <ul className="max-h-96 divide-y overflow-y-auto rounded-lg border text-sm">
              {rows.slice(0, all ? undefined : SHOWN).map((row) => (
                <li
                  key={row.line}
                  className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 p-3 md:grid-cols-[7rem_1fr_9rem_9rem]"
                >
                  <span className="text-muted-foreground">{day(row.on, locale)}</span>
                  <span className="col-span-2 row-start-2 min-w-0 md:col-span-1 md:row-start-auto">
                    <RowText row={row} />
                  </span>
                  <Money minor={row.amountMinor} locale={locale} className="font-medium md:text-end" />
                  <Money
                    minor={row.balanceMinor}
                    locale={locale}
                    className="text-muted-foreground hidden md:inline md:text-end"
                  />
                </li>
              ))}
            </ul>
            {rows.length > SHOWN && !all ? (
              <div>
                <Button variant="outline" className={tall} onClick={() => setAll(true)}>
                  {copy.bills.filterAll} ({whole(rows.length, locale)})
                </Button>
              </div>
            ) : null}
            {ready.leftOut > 0 ? (
              <p className="text-muted-foreground text-xs">
                {put(words.leftOut, { count: whole(ready.leftOut, locale) })}
              </p>
            ) : null}
          </section>
          <div className="grid gap-3 md:grid-cols-4">
            <Field label={words.from}>
              <DateInput
                value={from}
                max={days[0] ?? data.today}
                onChange={(value) => touch(() => setTyped((old) => ({ ...old, from: value })))}
              />
            </Field>
            <Field label={words.to}>
              <DateInput
                value={to}
                min={days.at(-1)}
                max={data.today}
                onChange={(value) => touch(() => setTyped((old) => ({ ...old, to: value })))}
              />
            </Field>
            <Field label={words.openingOn}>
              <MoneyInput
                copy={copy}
                value={opening}
                onChange={(value) => touch(() => setTyped((old) => ({ ...old, opening: value })))}
              />
            </Field>
            <Field label={words.closingOn}>
              <MoneyInput
                copy={copy}
                value={closing}
                onChange={(value) => touch(() => setTyped((old) => ({ ...old, closing: value })))}
              />
            </Field>
          </div>
          <p aria-live="polite" className={`text-sm font-medium ${gap === 0 ? "text-success" : ""}`}>
            {gap === 0 ? (
              `\u2713 ${words.adds}`
            ) : (
              <>
                {words.gap}: <Money minor={gap} locale={locale} />
              </>
            )}
          </p>
        </>
      ) : null}
      {checked ? (
        <div
          aria-live="polite"
          className={`flex flex-col gap-1 rounded-md border-s-4 p-3 text-sm ${checked.problem ? "border-warning bg-warning-bg" : "border-success bg-success-bg"}`}
        >
          {checked.problem ? <p className="font-medium">{words.checks[checked.problem]}</p> : null}
          {checked.problem === "statementGap" ? (
            <p>
              {words.difference}: <Money minor={checked.differenceMinor} locale={locale} />
            </p>
          ) : null}
          {checked.known > 0 ? <p>{put(words.known, { count: whole(checked.known, locale) })}</p> : null}
          {checked.beforeStart > 0 ? <p>{put(words.before, { count: whole(checked.beforeStart, locale) })}</p> : null}
          {checked.startsLate && !checked.problem ? <p>{words.startsLate}</p> : null}
        </div>
      ) : null}
      <NoteLine note={note} />
      <div className="flex flex-wrap gap-2">
        {checked && !checked.problem ? (
          <Button className={tall} disabled={busy} onClick={() => void save()}>
            {busy ? copy.saving : put(words.save, { count: whole(checked.newRows, locale) })}
          </Button>
        ) : (
          <Button className={tall} disabled={!complete || checking} onClick={() => void check()}>
            {checking ? words.checking : words.check}
          </Button>
        )}
        <Button variant="outline" className={tall} disabled={busy} onClick={onDone}>
          {copy.cancel}
        </Button>
      </div>
    </div>
  );
}

/** Reads the bank's file on this device, shows every row as it was read, and saves only after the Accountant says so. */
export function StatementUpload({ locale, data }: { locale: DashboardLocale; data: BankPage }) {
  const copy = accountingCopy[locale];
  const words = copy.bank;
  const [reading, setReading] = useState<Reading | null>(null);
  const [file, setFile] = useState(0);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);

  async function choose(chosen: File | undefined) {
    if (!chosen) return;
    setBusy(true);
    setNote(null);
    setReading(null);
    try {
      const rows = await openFile(chosen);
      if (typeof rows === "string") return setNote({ tone: "bad", text: words[rows] });
      const found = findColumns(rows);
      const on = found.columns.on;
      const order = on === undefined ? null : dateOrder(rows.slice(found.headerRow + 1).map((row) => row[on]));
      setFile((number) => number + 1);
      setReading({ rows, ...found, monthFirst: order?.monthFirst ?? false });
    } catch {
      setNote({ tone: "bad", text: words.badFile });
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageSection title={words.upload}>
      <div className="flex flex-col gap-5">
        <p className="text-muted-foreground text-sm">{words.uploadHelp}</p>
        <div className="max-w-md">
          <Field label={words.file}>
            <input
              type="file"
              accept=".xlsx,.csv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className={`${box} py-2 file:me-3 file:border-0 file:bg-transparent file:font-medium`}
              disabled={busy}
              onChange={(event) => {
                void choose(event.target.files?.[0]);
                // The same file can be chosen again after it was corrected.
                event.target.value = "";
              }}
            />
          </Field>
        </div>
        {busy ? <p className="text-sm">{words.reading}</p> : null}
        <NoteLine note={note} />
        {reading ? (
          <Preview
            key={file}
            locale={locale}
            data={data}
            reading={reading}
            onChange={setReading}
            onDone={() => setReading(null)}
          />
        ) : null}
      </div>
    </PageSection>
  );
}
