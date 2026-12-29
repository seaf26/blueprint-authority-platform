"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { PageSection } from "@/components/app/page-frame";
import { StatusBadge, type StatusKey } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { countText, dayText, momentText, sendPeople } from "@/lib/company/people";
import {
  type CountLine,
  nobodyCame,
  type SheetEntries,
  sheetEntries,
  tradeTotals,
} from "@/lib/company/worker-sheet.mjs";
import {
  keptSheet,
  moneyText,
  type SheetWorker,
  saveSheet,
  tradeName,
  type WorkersDay,
  type WorkersOverview,
  workersDayUrl,
} from "@/lib/company/workers";
import { amountText, fill, joinFacts } from "@/lib/i18n/company-attendance-copy";
import { companyWorkersCopy, workersError } from "@/lib/i18n/company-workers-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { OUTBOX_UPDATED, sendOutboxNow } from "@/lib/offline/client";

import { fieldClass, type Message, MessageLine, tapClass } from "../people/form-parts";
import { AddWorkerDialog } from "./add-worker-dialog";
import { DayDecision } from "./day-decision";
import { SubcontractorCounts } from "./subcontractor-counts";
import { WorkerDialog } from "./worker-dialog";

/** With more people than this, a search box is worth its place. */
const SEARCH_FROM = 12;
const NOTHING: SheetEntries = { ticks: [], counts: [] };
const STATE_BADGE: Record<WorkersDay["state"], StatusKey> = {
  none: "pending",
  open: "in-review",
  returned: "at-risk",
  approved: "approved",
};
const lineKey = (line: Pick<CountLine, "subcontractorId" | "tradeId">) => `${line.subcontractorId}/${line.tradeId}`;

export function DaySheet({
  initial,
  overview,
  locale,
  offline,
  onDirty,
  onChanged,
}: {
  readonly initial: WorkersDay;
  readonly overview: WorkersOverview;
  readonly locale: DashboardLocale;
  readonly offline: boolean;
  readonly onDirty: (dirty: boolean) => void;
  readonly onChanged: () => void;
}) {
  const copy = companyWorkersCopy[locale];
  const [data, setData] = useState(initial);
  const latest = useRef(initial);
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const [lines, setLines] = useState<Record<string, CountLine>>({});
  const [kept, setKept] = useState<SheetEntries>(NOTHING);
  const [message, setMessage] = useState<Message | null>(null);
  const [pending, setPending] = useState(false);
  const [adding, setAdding] = useState(false);
  const [opened, setOpened] = useState<SheetWorker | null>(null);
  const [search, setSearch] = useState("");
  const base = workersDayUrl(data.place.id, data.day);
  const changed = Object.keys(ticks).length + Object.keys(lines).length;
  const { trades } = overview;
  const numbers = (value: number) => countText(value, locale);

  useEffect(() => {
    onDirty(changed > 0);
    if (changed === 0) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed, onDirty]);

  /** The latest from the server. A change to a line that has moved on is dropped, never put over it. */
  const show = useCallback((next: WorkersDay) => {
    const before = latest.current;
    const version = (sheet: WorkersDay, id: string) =>
      sheet.workers.find((worker) => worker.id === id)?.recordVersion ?? null;
    const countVersion = (sheet: WorkersDay, key: string) =>
      sheet.counts.find((line) => lineKey(line) === key)?.recordVersion ?? 0;
    latest.current = next;
    setData(next);
    setTicks((current) =>
      next.canTick
        ? Object.fromEntries(Object.entries(current).filter(([id]) => version(before, id) === version(next, id)))
        : {},
    );
    setLines((current) =>
      next.canTick
        ? Object.fromEntries(
            Object.entries(current).filter(([key]) => countVersion(before, key) === countVersion(next, key)),
          )
        : {},
    );
  }, []);
  useEffect(() => show(initial), [initial, show]);

  const reload = useCallback(async () => {
    try {
      const response = await fetch(base, { credentials: "same-origin", cache: "no-store" });
      const answer = response.ok ? ((await response.json()) as { data?: WorkersDay }) : null;
      if (answer?.data) show(answer.data);
    } catch {
      // No signal: what is on screen stays.
    }
  }, [base, show]);

  useEffect(() => {
    let had = 0;
    const refresh = async () => {
      const { entries } = await keptSheet(`${base}/ticks`);
      setKept(entries);
      const waiting = entries.ticks.length + entries.counts.length;
      // What waited has gone: it was sent, or refused. Either way the server knows better now.
      if (had > 0 && waiting === 0) {
        setMessage(null);
        void reload();
        onChanged();
      }
      had = waiting;
    };
    const onUpdate = () => void refresh();
    void refresh();
    window.addEventListener(OUTBOX_UPDATED, onUpdate);
    return () => window.removeEventListener(OUTBOX_UPDATED, onUpdate);
  }, [base, reload, onChanged]);

  const keptTicks = useMemo(() => new Map(kept.ticks.map((entry) => [entry.workerId, entry.came])), [kept]);
  const savedTick = (worker: SheetWorker) => keptTicks.get(worker.id) ?? worker.came;
  const came = (worker: SheetWorker) => ticks[worker.id] ?? savedTick(worker);

  const savedLines = useMemo(() => {
    const all = new Map<string, CountLine>(data.counts.map((line) => [lineKey(line), line]));
    for (const line of kept.counts) all.set(lineKey(line), line);
    return all;
  }, [data.counts, kept]);
  // A line taken off stays in the answer with its version, but is shown only while its change is not saved yet.
  const counts = [...new Map([...savedLines, ...Object.entries(lines)])]
    .filter(([key, { headcount }]) => headcount > 0 || lines[key] !== undefined)
    .map(([, { subcontractorId, tradeId, headcount }]) => ({ subcontractorId, tradeId, headcount }));

  function tick(next: Record<string, boolean>) {
    setMessage(null);
    setTicks((current) => {
      const all = { ...current, ...next };
      for (const worker of data.workers) if (all[worker.id] === savedTick(worker)) delete all[worker.id];
      return all;
    });
  }

  function count(line: CountLine) {
    setMessage(null);
    setLines((current) => {
      const all = { ...current, [lineKey(line)]: line };
      if ((savedLines.get(lineKey(line))?.headcount ?? 0) === line.headcount) delete all[lineKey(line)];
      return all;
    });
  }

  async function save(entries: SheetEntries) {
    setPending(true);
    setMessage(null);
    const result = await saveSheet(data.place.id, data.day, entries, dayText(data.day, locale));
    setPending(false);
    if (result.ok === "kept" || result.ok) {
      setTicks({});
      setLines({});
      if (result.ok === "kept") return setMessage({ kind: "ok", text: copy.kept });
      show(result.data);
      setMessage({ kind: "ok", text: copy.saved });
      return onChanged();
    }
    setMessage({ kind: "error", text: workersError(copy, result.status, result.code) });
    if (result.status === 409) {
      await reload();
      // Ticks the phone still holds may be the ones refused: let them settle into the list of things to look at.
      if (kept.ticks.length + kept.counts.length > 0) void sendOutboxNow();
    }
  }

  /** Sent back, but nothing on it is wrong. Never kept on the phone: a late copy could answer a newer question. */
  async function confirmRight() {
    setPending(true);
    setMessage(null);
    const result = await sendPeople<WorkersDay>(`${base}/ticks`, "PUT", { ticks: [], counts: [] });
    setPending(false);
    if (!result.ok) return setMessage({ kind: "error", text: workersError(copy, result.status, result.code) });
    show(result.data);
    setMessage({ kind: "ok", text: copy.saved });
    onChanged();
  }

  const present = data.workers.filter(came);
  const wanted = search.trim().toLowerCase();
  const shown = wanted
    ? data.workers.filter((worker) =>
        `${worker.name} ${tradeName(trades, worker.tradeId, locale)}`.toLowerCase().includes(wanted),
      )
    : data.workers;
  const totals = tradeTotals(
    trades,
    present.map(({ tradeId }) => tradeId),
    counts,
  );
  const waiting = kept.ticks.length + kept.counts.length;
  const sum = (key: "own" | "subcontractors") => totals.reduce((all, line) => all + line[key], 0);

  return (
    <PageSection
      title={dayText(data.day, locale)}
      action={<StatusBadge status={STATE_BADGE[data.state]}>{copy.states[data.state]}</StatusBadge>}
    >
      <div className="grid gap-6">
        {data.note ? (
          <p className="bg-warning-bg text-warning rounded-md px-3 py-2 text-sm">
            <bdi>{fill(copy.noteFrom, { note: data.note })}</bdi>
          </p>
        ) : null}
        {data.approvedAt ? (
          <p className="text-muted-foreground text-sm">
            <bdi>
              {fill(copy.approvedBy, {
                who: data.approvedBy ?? copy.someone,
                when: momentText(data.approvedAt, locale),
              })}
            </bdi>
          </p>
        ) : null}

        <section aria-labelledby="own-workers" className="grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold" id="own-workers">
                {copy.ownWorkers}
              </h2>
              {data.workers.length > 0 ? (
                <p className="text-sm tabular-nums" role="status">
                  {fill(data.state === "approved" ? copy.cameOnly : copy.cameCount, {
                    count: numbers(present.length),
                    total: numbers(data.workers.length),
                  })}
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2">
              {data.canTick && present.length < data.workers.length ? (
                <Button
                  type="button"
                  className={tapClass}
                  disabled={pending}
                  variant="outline"
                  onClick={() => tick(Object.fromEntries(shown.map((worker) => [worker.id, true])))}
                >
                  {copy.tickAll}
                </Button>
              ) : null}
              {data.canList ? (
                <Button
                  type="button"
                  className={tapClass}
                  disabled={offline}
                  variant="outline"
                  onClick={() => setAdding(true)}
                >
                  {copy.addWorker}
                </Button>
              ) : null}
            </div>
          </div>
          {data.canList && offline ? <p className="text-muted-foreground text-xs">{copy.needsSignal}</p> : null}
          {data.workers.length === 0 ? (
            <p className="text-sm">{data.state === "approved" ? copy.nobodyApproved : copy.nobody}</p>
          ) : null}
          {data.workers.length > SEARCH_FROM ? (
            <input
              aria-label={copy.search}
              className={fieldClass}
              placeholder={copy.search}
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          ) : null}
          {wanted && shown.length === 0 ? <p className="text-sm">{copy.noMatch}</p> : null}
          <ul className="grid gap-2 md:grid-cols-2 empty:hidden">
            {shown.map((worker) => (
              <WorkerRow
                key={worker.id}
                came={came(worker)}
                canTick={data.canTick}
                disabled={pending}
                locale={locale}
                trade={tradeName(trades, worker.tradeId, locale)}
                waiting={ticks[worker.id] === undefined && keptTicks.has(worker.id)}
                worker={worker}
                onOpen={worker.hasPhone === undefined ? null : () => setOpened(worker)}
                onTick={(next) => tick({ [worker.id]: next })}
              />
            ))}
          </ul>
        </section>

        <SubcontractorCounts
          canEdit={data.canTick}
          counts={counts}
          locale={locale}
          offline={offline}
          subcontractors={overview.subcontractors}
          trades={trades}
          onCount={count}
        />

        {totals.length > 0 ? (
          <section aria-labelledby="site-totals" className="grid gap-2">
            <h2 className="text-base font-semibold" id="site-totals">
              {copy.totals}: <span className="tabular-nums">{numbers(sum("own") + sum("subcontractors"))}</span>
            </h2>
            <p className="text-muted-foreground text-sm tabular-nums">
              {joinFacts(
                [`${copy.own}: ${numbers(sum("own"))}`, `${copy.sub}: ${numbers(sum("subcontractors"))}`],
                locale,
              )}
            </p>
            <ul className="flex flex-wrap gap-2">
              {totals.map(({ tradeId, own, subcontractors }) => (
                <li key={tradeId} className="bg-muted rounded-md px-3 py-1.5 text-sm">
                  <bdi>{tradeName(trades, tradeId, locale)}</bdi>{" "}
                  <strong className="tabular-nums">{numbers(own + subcontractors)}</strong>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {data.wages && data.wages.trades.length > 0 ? (
          <section aria-labelledby="day-wages" className="grid gap-2">
            <h2 className="text-base font-semibold" id="day-wages">
              {copy.wagesTitle}: <span className="tabular-nums">{moneyText(data.wages.total, locale)}</span>
            </h2>
            <p className="text-muted-foreground text-sm">{copy.wagesHint}</p>
            <ul className="grid gap-1 text-sm">
              {data.wages.trades.map((line) => (
                <li key={line.tradeId} className="flex flex-wrap justify-between gap-2 border-b py-1.5 last:border-b-0">
                  <span>
                    <bdi>{tradeName(trades, line.tradeId, locale)}</bdi> × {numbers(line.workers)}
                  </span>
                  <span className="tabular-nums">
                    {line.rate === null || line.amount === null
                      ? copy.noRate
                      : joinFacts(
                          [fill(copy.perDay, { rate: moneyText(line.rate, locale) }), moneyText(line.amount, locale)],
                          locale,
                        )}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <MessageLine message={message} />
        {data.canTick && changed > 0 ? (
          <div className="bg-card sticky bottom-0 z-10 -mx-2 flex flex-wrap items-center gap-2 border-t px-2 py-3">
            <span className="text-sm" role="status">
              {amountText(copy.unsaved, changed, locale)}
            </span>
            <Button
              type="button"
              className={tapClass}
              disabled={pending}
              onClick={() => save(sheetEntries(data, { ticks, counts: Object.values(lines) }))}
            >
              {pending ? copy.saving : copy.save}
            </Button>
            <Button
              type="button"
              className={tapClass}
              disabled={pending}
              variant="outline"
              onClick={() => {
                setTicks({});
                setLines({});
                setMessage(null);
              }}
            >
              {copy.cancel}
            </Button>
          </div>
        ) : null}
        {data.canTick && changed === 0 && data.state === "none" && waiting === 0 && data.workers.length > 0 ? (
          <Button
            type="button"
            className={`${tapClass} w-fit`}
            disabled={pending}
            variant="outline"
            onClick={() => save(nobodyCame(data))}
          >
            {copy.saveNobody}
          </Button>
        ) : null}
        {data.canTick && changed === 0 && data.state === "returned" && waiting === 0 ? (
          <Button
            type="button"
            className={`${tapClass} w-fit`}
            disabled={pending || offline}
            variant="outline"
            onClick={() => void confirmRight()}
          >
            {copy.isRight}
          </Button>
        ) : null}

        <DayDecision
          key={data.recordVersion}
          blockedBy={changed > 0 ? copy.saveFirst : waiting > 0 ? copy.waitingSignal : null}
          came={present.length}
          data={data}
          locale={locale}
          subcontractorPeople={sum("subcontractors")}
          onDone={(next, text) => {
            show(next);
            setMessage({ kind: "ok", text });
            onChanged();
          }}
          onRefused={(status, code) => {
            setMessage({ kind: "error", text: workersError(copy, status, code) });
            if (status === 409) void reload();
          }}
        />
      </div>

      {adding ? (
        <AddWorkerDialog
          locale={locale}
          placeId={data.place.id}
          trades={trades}
          onAdded={(name) => {
            setAdding(false);
            setMessage({ kind: "ok", text: fill(copy.added, { name }) });
            void reload();
            onChanged();
          }}
          onClose={() => setAdding(false)}
        />
      ) : null}
      {opened ? (
        <WorkerDialog
          isListed={opened.isListed}
          locale={locale}
          placeId={data.place.id}
          trades={trades}
          workerId={opened.id}
          onChanged={(text) => {
            setOpened(null);
            setMessage({ kind: "ok", text });
            void reload();
            onChanged();
          }}
          onClose={() => setOpened(null)}
        />
      ) : null}
    </PageSection>
  );
}

function WorkerRow({
  worker,
  trade,
  came,
  canTick,
  disabled,
  waiting,
  locale,
  onTick,
  onOpen,
}: {
  readonly worker: SheetWorker;
  readonly trade: string;
  readonly came: boolean;
  readonly canTick: boolean;
  readonly disabled: boolean;
  readonly waiting: boolean;
  readonly locale: DashboardLocale;
  readonly onTick: (came: boolean) => void;
  readonly onOpen: (() => void) | null;
}) {
  const copy = companyWorkersCopy[locale];
  const missing = [
    ...(worker.hasPhone === false ? [copy.missingPhone] : []),
    ...(worker.hasIdNumber === false ? [copy.missingId] : []),
  ];
  const named = worker.elsewhere.find(({ label }) => label !== null)?.label;
  const about = (
    <span className="grid min-w-0 gap-0.5">
      <span className="text-sm font-semibold break-words">
        <bdi>{worker.name}</bdi>
      </span>
      <span className="text-muted-foreground text-xs">
        <bdi>{trade}</bdi>
        {worker.isListed ? null : ` (${copy.notListed})`}
      </span>
    </span>
  );
  return (
    <li className={`grid content-start gap-2 rounded-lg border p-3 ${came ? "border-primary/50" : ""}`}>
      <div className="flex items-start justify-between gap-2">
        {canTick ? (
          <label className="-m-1 flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3 p-1">
            <input
              checked={came}
              className="accent-primary size-6 shrink-0"
              disabled={disabled}
              type="checkbox"
              onChange={(event) => onTick(event.target.checked)}
            />
            {about}
          </label>
        ) : (
          <div className="flex min-h-11 min-w-0 items-center gap-3">
            {came ? <StatusBadge status="approved">{copy.came}</StatusBadge> : null}
            {about}
          </div>
        )}
        {onOpen ? (
          <Button
            type="button"
            aria-label={fill(copy.detailsOf, { name: worker.name })}
            className={tapClass}
            variant="ghost"
            onClick={onOpen}
          >
            {copy.details}
          </Button>
        ) : null}
      </div>
      {worker.elsewhere.length > 0 ? (
        <p className="bg-warning-bg text-warning rounded-md px-2 py-1 text-xs">
          <span aria-hidden="true">▲ </span>
          <bdi>{named ? fill(copy.elsewhere, { site: named }) : copy.elsewhereUnnamed}</bdi>
        </p>
      ) : null}
      {waiting ? <StatusBadge status="pending">{copy.waitingSignal}</StatusBadge> : null}
      {missing.length > 0 ? <p className="text-muted-foreground text-xs">{joinFacts(missing, locale)}</p> : null}
    </li>
  );
}
