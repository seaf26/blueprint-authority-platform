"use client";

import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { countText, sendPeople } from "@/lib/company/people";
import type { CountLine } from "@/lib/company/worker-sheet.mjs";
import { type Subcontractor, type Trade, tradeName, WORKERS_API } from "@/lib/company/workers";
import { fill } from "@/lib/i18n/company-attendance-copy";
import { companyWorkersCopy, workersError } from "@/lib/i18n/company-workers-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { FormField, fieldClass, type Message, MessageLine, tapClass } from "../people/form-parts";

const NEW = "new";
/** The server's own limit for one line. */
const MOST = 5000;
const asCount = (typed: string): number | null =>
  /^\d{1,4}$/.test(typed.trim()) && Number(typed) <= MOST ? Number(typed) : null;

/** How many people of each subcontractor were on site: a number by trade, with no names and no wages. */
export function SubcontractorCounts({
  counts,
  subcontractors,
  trades,
  canEdit,
  offline,
  locale,
  onCount,
}: {
  readonly counts: readonly CountLine[];
  readonly subcontractors: readonly Subcontractor[];
  readonly trades: readonly Trade[];
  readonly canEdit: boolean;
  readonly offline: boolean;
  readonly locale: DashboardLocale;
  readonly onCount: (line: CountLine) => void;
}) {
  const copy = companyWorkersCopy[locale];
  const titleId = useId();
  const [known, setKnown] = useState(subcontractors);
  const [company, setCompany] = useState("");
  const [newName, setNewName] = useState("");
  const [trade, setTrade] = useState("");
  const [people, setPeople] = useState("");
  const [message, setMessage] = useState<Message | null>(null);
  const [pending, setPending] = useState(false);
  const nameOf = (id: string) => [...known, ...subcontractors].find((entry) => entry.id === id)?.name ?? "";

  async function add() {
    const headcount = asCount(people);
    if (!company || !trade || !headcount || (company === NEW && !newName.trim()))
      return setMessage({ kind: "error", text: copy.chooseLine });
    setMessage(null);
    let subcontractorId = company;
    if (company === NEW) {
      setPending(true);
      const result = await sendPeople<{ subcontractors: Subcontractor[] }>(`${WORKERS_API}/subcontractors`, "POST", {
        name: newName.trim(),
      });
      setPending(false);
      if (!result.ok) return setMessage({ kind: "error", text: workersError(copy, result.status, result.code) });
      const wanted = newName.trim().replace(/\s+/g, " ").toLowerCase();
      const made = result.data.subcontractors.find(({ name }) => name.toLowerCase() === wanted);
      setKnown(result.data.subcontractors);
      if (!made) return setMessage({ kind: "error", text: copy.errors.failed });
      subcontractorId = made.id;
      setCompany(made.id);
      setNewName("");
    }
    onCount({ subcontractorId, tradeId: trade, headcount });
    setTrade("");
    setPeople("");
  }

  if (!canEdit && counts.length === 0) return null;
  return (
    <section aria-labelledby={titleId} className="grid gap-3">
      <div>
        <h2 className="text-base font-semibold" id={titleId}>
          {copy.subcontractors}
        </h2>
        <p className="text-muted-foreground text-sm">{copy.subcontractorsHint}</p>
      </div>
      {counts.length === 0 ? <p className="text-sm">{copy.noCounts}</p> : null}
      <ul className="grid gap-2 md:grid-cols-2 empty:hidden">
        {counts.map((line) => {
          const name = nameOf(line.subcontractorId);
          const trade = tradeName(trades, line.tradeId, locale);
          return (
            <li
              key={`${line.subcontractorId}/${line.tradeId}`}
              className="flex min-h-14 items-center justify-between gap-3 rounded-lg border p-3"
            >
              <span className="grid min-w-0 gap-0.5">
                <span className="text-sm font-semibold break-words">
                  <bdi>{name}</bdi>
                </span>
                <span className="text-muted-foreground text-xs">
                  <bdi>{trade}</bdi>
                </span>
              </span>
              {canEdit ? (
                <CountBox
                  key={line.headcount}
                  label={fill(copy.countLabel, { name, trade })}
                  value={line.headcount}
                  onChange={(headcount) => onCount({ ...line, headcount })}
                />
              ) : (
                <strong className="tabular-nums">{countText(line.headcount, locale)}</strong>
              )}
            </li>
          );
        })}
      </ul>
      {canEdit ? (
        <div className="bg-muted/40 grid gap-3 rounded-lg p-3 sm:grid-cols-[1.4fr_1fr_0.7fr_auto] sm:items-end">
          <div className="grid gap-3">
            <FormField label={copy.subcontractor}>
              <select className={fieldClass} value={company} onChange={(event) => setCompany(event.target.value)}>
                <option value="" />
                {known.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
                {offline ? null : <option value={NEW}>{copy.newSubcontractor}</option>}
              </select>
            </FormField>
            {company === NEW ? (
              <FormField label={copy.subcontractorName}>
                <input
                  className={fieldClass}
                  dir="auto"
                  maxLength={160}
                  value={newName}
                  onChange={(event) => setNewName(event.target.value)}
                />
              </FormField>
            ) : null}
          </div>
          <FormField label={copy.trade}>
            <select className={fieldClass} value={trade} onChange={(event) => setTrade(event.target.value)}>
              <option value="" />
              {trades.map(({ id }) => (
                <option key={id} value={id}>
                  {tradeName(trades, id, locale)}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label={copy.people}>
            <input
              className={fieldClass}
              inputMode="numeric"
              max={MOST}
              min={1}
              type="number"
              value={people}
              onChange={(event) => setPeople(event.target.value)}
            />
          </FormField>
          <Button type="button" className={tapClass} disabled={pending} variant="outline" onClick={add}>
            {copy.addLine}
          </Button>
        </div>
      ) : null}
      <MessageLine message={message} />
    </section>
  );
}

/** A number typed over an earlier one. Zero takes the line off; anything unreadable goes back to what it was. */
function CountBox({
  label,
  value,
  onChange,
}: {
  readonly label: string;
  readonly value: number;
  readonly onChange: (headcount: number) => void;
}) {
  const [typed, setTyped] = useState(String(value));
  return (
    <input
      aria-label={label}
      className={`${fieldClass} w-24 text-center tabular-nums`}
      inputMode="numeric"
      max={MOST}
      min={0}
      type="number"
      value={typed}
      onBlur={() => asCount(typed) === null && setTyped(String(value))}
      onChange={(event) => {
        setTyped(event.target.value);
        const next = asCount(event.target.value);
        if (next !== null && next !== value) onChange(next);
      }}
    />
  );
}
