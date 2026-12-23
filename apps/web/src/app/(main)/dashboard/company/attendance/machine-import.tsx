"use client";

import { useState } from "react";

import { Fold } from "@/components/app/fold";
import { Button } from "@/components/ui/button";
import { clockText } from "@/lib/company/attendance";
import {
  type Cell,
  type Columns,
  type DayOrder,
  dayOrder,
  decodeText,
  guessColumns,
  type MachinePerson,
  parseText,
  readDays,
} from "@/lib/company/machine-file.mjs";
import { countText, dayText, type PersonName, personJob, personName, sendPeople } from "@/lib/company/people";
import { detectSpreadsheetBytes } from "@/lib/files/spreadsheet-preview.mjs";
import { amountText, attendanceError, companyAttendanceCopy, fill } from "@/lib/i18n/company-attendance-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { FormField, fieldClass, MessageLine, tapClass } from "../people/form-parts";

const MAX_BYTES = 5 * 1024 * 1024;
const ROWS_AT_ONCE = 1000;
const CODES_AT_ONCE = 500;
const COUNTS = ["added", "updated", "same", "kept", "closed", "skipped"] as const;
type Counts = Record<(typeof COUNTS)[number], number>;
type Links = Record<string, string>;

const plain = (text: string | null) => (text ?? "").trim().replace(/\s+/g, " ").toLowerCase();

/** A name in the file that is exactly one person's name is filled in; anything less is left to HR. */
function suggest(numbers: MachinePerson[], people: PersonName[], known: Links): Links {
  const links = { ...known };
  for (const { code, name } of numbers) {
    if (links[code] || !plain(name)) continue;
    const same = people.filter((person) => [person.nameAr, person.nameEn].some((own) => plain(own) === plain(name)));
    if (same.length === 1) links[code] = same[0].id;
  }
  return links;
}

/** The file is opened here, in the browser. Only number, day and times are sent, after HR has checked them. */
export function MachineImport({ locale, onAdded }: { readonly locale: DashboardLocale; readonly onAdded: () => void }) {
  const copy = companyAttendanceCopy[locale];
  const [rows, setRows] = useState<Cell[][] | null>(null);
  const [columns, setColumns] = useState<Columns | null>(null);
  const [order, setOrder] = useState<{ order: DayOrder; sure: boolean }>({ order: "dmy", sure: true });
  const [people, setPeople] = useState<PersonName[]>([]);
  const [known, setKnown] = useState<Links>({});
  const [chosen, setChosen] = useState<Links>({});
  const [counts, setCounts] = useState<Counts | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const found = rows && columns ? readDays(rows, columns, order.order) : null;
  const links = found ? { ...suggest(found.people, people, known), ...chosen } : {};
  const ready = found?.days.filter((day) => links[day.code]) ?? [];
  const width = rows ? Math.max(0, ...rows.slice(0, 60).map((row) => row.length)) : 0;

  async function choose(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    setCounts(null);
    setRows(null);
    setChosen({});
    try {
      if (file.size > MAX_BYTES) return setError(copy.badFile);
      const bytes = new Uint8Array(await file.arrayBuffer());
      const kind = detectSpreadsheetBytes(bytes);
      if (kind === "xls") return setError(copy.oldExcel);
      let read: Cell[][];
      if (kind === "xlsx") {
        const { default: readExcelFile } = await import("read-excel-file/browser");
        const sheets = (await readExcelFile(file)) as unknown as { data: Cell[][] }[];
        read = sheets[0]?.data ?? [];
      } else read = parseText(decodeText(bytes));
      if (read.length === 0) return setError(copy.badFile);

      const response = await fetch("/api/company/attendance/codes", { credentials: "same-origin", cache: "no-store" });
      const answer = (await response.json().catch(() => ({}))) as {
        data?: { codes: { code: string; personId: string }[]; people: PersonName[] };
      };
      if (!response.ok || !answer.data) return setError(attendanceError(copy, response.status, ""));
      const guess = guessColumns(read);
      setPeople(answer.data.people);
      setKnown(Object.fromEntries(answer.data.codes.map(({ code, personId }) => [code, personId])));
      setColumns(guess);
      setOrder(guess.day >= 0 ? dayOrder(read, guess.day) : { order: "dmy", sure: true });
      setRows(read);
    } catch {
      setError(copy.badFile);
    } finally {
      setBusy(false);
    }
  }

  async function add() {
    if (ready.length === 0) return setError(copy.nothingToAdd);
    setBusy(true);
    setError(null);
    const codes = [...new Set(ready.map((day) => day.code))].map((code) => ({ code, personId: links[code] }));
    const total: Counts = { added: 0, updated: 0, same: 0, kept: 0, closed: 0, skipped: 0 };
    // Numbers go first: a day can only be stored once its number has a person.
    const parts: { codes: typeof codes; rows: typeof ready }[] = [];
    for (let at = 0; at < codes.length; at += CODES_AT_ONCE) {
      parts.push({ codes: codes.slice(at, at + CODES_AT_ONCE), rows: [] });
    }
    for (let at = 0; at < ready.length; at += ROWS_AT_ONCE) {
      parts.push({ codes: [], rows: ready.slice(at, at + ROWS_AT_ONCE) });
    }
    for (const part of parts) {
      const result = await sendPeople<Counts>("/api/company/attendance/import", "POST", part);
      if (!result.ok) {
        setBusy(false);
        // Adding the same file again is safe, so a stop half way needs nothing more than another try.
        return setError(attendanceError(copy, result.status, result.code));
      }
      for (const key of COUNTS) total[key] += result.data[key];
    }
    setBusy(false);
    setCounts(total);
    setRows(null);
    onAdded();
  }

  function columnField(key: keyof Columns, label: string, optional: boolean) {
    return (
      <FormField label={label}>
        <select
          className={fieldClass}
          value={columns?.[key] ?? -1}
          onChange={(event) => {
            const next = Number(event.target.value);
            setColumns((before) => (before ? { ...before, [key]: next } : before));
            if (key === "day" && rows && next >= 0) setOrder(dayOrder(rows, next));
          }}
        >
          <option value={-1} disabled={!optional}>
            {copy.none}
          </option>
          {Array.from({ length: width }, (_, index) => {
            const sample = rows?.find((row) => typeof row[index] === "string" && row[index] !== "")?.[index];
            return (
              // biome-ignore lint/suspicious/noArrayIndexKey: a column is its position.
              <option key={index} value={index}>
                {fill(copy.column, { number: countText(index + 1, locale) })}
                {typeof sample === "string" ? ` · ${sample.slice(0, 24)}` : ""}
              </option>
            );
          })}
        </select>
      </FormField>
    );
  }

  const first = found?.days[0];
  return (
    <Fold title={copy.machine}>
      <p className="text-muted-foreground text-sm">{copy.machineIntro}</p>
      <FormField label={rows || counts ? copy.startAgain : copy.chooseFile}>
        <input
          accept=".xlsx,.xls,.csv,.txt,.dat"
          className={fieldClass}
          disabled={busy}
          type="file"
          onChange={(event) => {
            void choose(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
      </FormField>
      {busy && !rows ? (
        <p className="text-sm" role="status">
          {copy.reading}
        </p>
      ) : null}

      {rows && columns && found ? (
        <>
          <h3 className="text-sm font-semibold">{copy.checkColumns}</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {columnField("code", copy.colCode, false)}
            {columnField("day", copy.colDay, false)}
            {columnField("time", copy.colTime, false)}
            {columnField("secondTime", copy.colSecond, true)}
            {columnField("name", copy.colName, true)}
            <FormField label={copy.order}>
              <select
                className={fieldClass}
                value={order.order}
                onChange={(event) => setOrder({ order: event.target.value as DayOrder, sure: true })}
              >
                <option value="dmy">{copy.orderDmy}</option>
                <option value="mdy">{copy.orderMdy}</option>
              </select>
            </FormField>
          </div>
          {order.sure ? null : <p className="text-sm">{copy.orderUnsure}</p>}
          {first ? (
            <p className="bg-muted rounded-md px-3 py-2 text-sm">
              <bdi>
                {fill(copy.firstLine, {
                  code: first.code,
                  day: dayText(first.day, locale),
                  time: first.leftAt
                    ? fill(copy.workedFrom, {
                        from: clockText(first.cameAt, locale),
                        to: clockText(first.leftAt, locale),
                      })
                    : clockText(first.cameAt, locale),
                })}
              </bdi>
            </p>
          ) : (
            <p className="text-sm">{copy.noLines}</p>
          )}
          {found.unread > 0 && first ? (
            <p className="text-muted-foreground text-xs">{amountText(copy.unreadLines, found.unread, locale)}</p>
          ) : null}
          {first ? (
            <>
              <div>
                <h3 className="text-sm font-semibold">{copy.whoIs}</h3>
                <p className="text-muted-foreground text-xs">{copy.whoIsHint}</p>
              </div>
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {found.people.map(({ code, name }) => (
                  <li key={code}>
                    <FormField label={fill(copy.number, { code })} hint={name ?? undefined}>
                      <select
                        className={fieldClass}
                        value={links[code] ?? ""}
                        onChange={(event) => setChosen((before) => ({ ...before, [code]: event.target.value }))}
                      >
                        <option value="">{copy.leaveOut}</option>
                        {people.map((person) => (
                          <option key={person.id} value={person.id}>
                            {personName(person, locale)} · {personJob(person, locale)}
                          </option>
                        ))}
                      </select>
                    </FormField>
                  </li>
                ))}
              </ul>
              <Button type="button" className={`${tapClass} w-fit`} disabled={busy || ready.length === 0} onClick={add}>
                {busy ? copy.adding : amountText(copy.addDays, ready.length, locale)}
              </Button>
              {ready.length === 0 ? <p className="text-muted-foreground text-sm">{copy.nothingToAdd}</p> : null}
            </>
          ) : null}
        </>
      ) : null}

      <MessageLine message={error ? { kind: "error", text: error } : null} />
      {counts ? (
        <ul className="grid gap-1 rounded-md border px-3 py-2 text-sm" role="status">
          {COUNTS.filter((key) => key === "added" || counts[key] > 0).map((key) => (
            <li key={key}>{fill(copy.result[key], { count: countText(counts[key], locale) })}</li>
          ))}
        </ul>
      ) : null}
    </Fold>
  );
}
