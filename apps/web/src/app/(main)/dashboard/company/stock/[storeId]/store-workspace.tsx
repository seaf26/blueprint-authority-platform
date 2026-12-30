"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { PageSection } from "@/components/app/page-frame";
import { Button } from "@/components/ui/button";
import { amount, STOCK_TIME_ZONE, type StockMoveRequest, type StorePage } from "@/lib/company/stock";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { put, stockCopy } from "@/lib/i18n/stock-copy";
import { OUTBOX_UPDATED, phoneIsOffline } from "@/lib/offline/client";

import { SiteOutboxList } from "../../../site/site-outbox";
import { NoteLine, tall, useStockSend } from "../stock-parts";
import { CountSheet, ReturnForm, SendForm, WasteForm } from "./store-control-forms";
import { CountRow, MoveRow, ReturnRow, WasteRow } from "./store-control-records";
import { CountForm, DeliveryForm, IssueForm, type StockForm } from "./store-forms";
import { StorePlan } from "./store-plan";
import { IssueRow, MaterialRow, ReceiptRow } from "./store-records";
import { UseQuestionRow } from "./store-use-questions";
import { RequestRow, StoreWarnings } from "./store-warnings";

const FIRST = 10;

/** The first rows at once, the rest on one press. A row a link points at is never left out. */
export function Rows<T extends { id: string }>({
  rows,
  locale,
  empty,
  render,
}: {
  rows: T[];
  locale: DashboardLocale;
  empty: string;
  render: (row: T) => ReactNode;
}) {
  const [all, setAll] = useState(false);
  useEffect(() => {
    const reach = () => {
      const id = window.location.hash.replace("#stock-", "");
      if (id && rows.findIndex((row) => row.id === id) >= FIRST) setAll(true);
    };
    reach();
    window.addEventListener("hashchange", reach);
    return () => window.removeEventListener("hashchange", reach);
  }, [rows]);
  if (rows.length === 0) return <p className="text-muted-foreground text-sm">{empty}</p>;
  return (
    <>
      <ul className="-my-3">{(all ? rows : rows.slice(0, FIRST)).map(render)}</ul>
      {!all && rows.length > FIRST ? (
        <Button variant="outline" className={`${tall} mt-4`} onClick={() => setAll(true)}>
          {put(stockCopy[locale].showAll, { count: amount(rows.length, locale) })}
        </Button>
      ) : null}
    </>
  );
}

export function StoreWorkspace({ locale, page }: { locale: DashboardLocale; page: StorePage }) {
  const copy = stockCopy[locale];
  const router = useRouter();
  const { store } = page;
  const [form, setForm] = useState<{ kind: StockForm; materialId?: string; request?: StockMoveRequest } | null>(null);
  const [done, setDone] = useState("");
  const [offline, setOffline] = useState(false);
  const formArea = useRef<HTMLDivElement>(null);
  const start = useStockSend(locale);
  const held = page.materials.filter(
    (material) => material.quantity !== null || (page.balancesHidden && material.held),
  );
  const counting = page.stocktakes.find((count) => count.can.count);
  // The next step after sending a count is saying why it differs, so that record comes to the top too.
  const explaining = page.stocktakes.find((count) => count.can.explain);
  const listed = page.stocktakes.filter((count) => count !== explaining);
  const countOpen = page.stocktakes.some((count) => ["counting", "explain", "waiting"].includes(count.state));
  const countable = !countOpen && page.materials.some((material) => material.active && material.canCount);
  const atWork = page.work.some((item) => item.uses.some((use) => use.atWork > 0));

  useEffect(() => {
    const read = () => setOffline(phoneIsOffline());
    // Work kept on the phone was sent, or refused: show what the server has now.
    const changed = () => {
      if (phoneIsOffline()) return;
      setDone((text) => (text === copy.keptOnPhone ? "" : text));
      router.refresh();
    };
    read();
    window.addEventListener("online", read);
    window.addEventListener("offline", read);
    window.addEventListener(OUTBOX_UPDATED, changed);
    return () => {
      window.removeEventListener("online", read);
      window.removeEventListener("offline", read);
      window.removeEventListener(OUTBOX_UPDATED, changed);
    };
  }, [router, copy.keptOnPhone]);

  useEffect(() => {
    // The open form, and after saving the line that says so: both sit here, above the lists.
    if (form || done) formArea.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [form, done]);

  // A record that changed starts fresh (its key carries the version), so an old message never stays under it.
  const open = (kind: StockForm, materialId?: string) => {
    setDone("");
    setForm({ kind, materialId });
  };
  const formProps = {
    locale,
    page,
    onDone: (text: string) => {
      setDone(text);
      setForm(null);
    },
    onCancel: () => setForm(null),
  };
  const titles: Record<StockForm, string> = {
    receive: copy.receive,
    give: copy.give,
    ask: copy.ask,
    count: copy.countTitle,
    return: copy.giveBackTitle,
    send: copy.sendAway,
    waste: copy.waste,
  };
  // The same id when the first try got no answer, so a second press never opens a second count.
  const [countId] = useState(() => crypto.randomUUID());
  const startCount = async () => {
    setDone("");
    await start.send(`/stores/${store.id}/stocktakes`, "POST", { id: countId });
  };
  // On a phone the other jobs sit two in a row under the main ones.
  const others: { key: string; label: string; show: boolean; run: () => void }[] = [
    { key: "return", label: copy.giveBack, show: store.can.keep && atWork, run: () => open("return") },
    {
      key: "send",
      label: copy.sendAway,
      show: store.can.keep && page.destinations.length > 0 && page.materials.some((one) => one.held),
      run: () => open("send"),
    },
    {
      key: "waste",
      label: copy.waste,
      show: atWork || (store.can.keep && page.materials.some((one) => one.held)),
      run: () => open("waste"),
    },
    {
      key: "stocktake",
      label: copy.startCount,
      show: store.can.keep && !countOpen && page.materials.some((one) => one.held),
      run: () => void startCount(),
    },
    { key: "count", label: copy.countHere, show: store.can.keep && countable, run: () => open("count") },
  ];

  return (
    <>
      {offline ? (
        <p className="bg-warning-bg text-warning rounded-md px-4 py-3 text-sm font-medium" role="status">
          {`\u25B2 ${copy.noSignal}`}
        </p>
      ) : null}
      <SiteOutboxList locale={locale} timeZone={STOCK_TIME_ZONE} />

      <div ref={formArea} className="flex scroll-mt-16 flex-col gap-4 empty:hidden">
        {form ? (
          <PageSection title={titles[form.kind]}>
            {form.kind === "receive" ? <DeliveryForm {...formProps} /> : null}
            {form.kind === "give" || form.kind === "ask" ? (
              <IssueForm key={form.kind} {...formProps} mode={form.kind} />
            ) : null}
            {form.kind === "count" ? (
              <CountForm key={form.materialId ?? ""} {...formProps} materialId={form.materialId} />
            ) : null}
            {form.kind === "return" ? <ReturnForm {...formProps} /> : null}
            {form.kind === "send" ? (
              <SendForm key={form.request?.id ?? ""} {...formProps} request={form.request} />
            ) : null}
            {form.kind === "waste" ? <WasteForm {...formProps} /> : null}
          </PageSection>
        ) : store.active && (store.can.keep || store.can.ask) ? (
          <div className="flex flex-wrap gap-2">
            {store.can.keep ? (
              <Button className={`${tall} max-sm:flex-1`} onClick={() => open("receive")}>
                {copy.receive}
              </Button>
            ) : null}
            {store.can.keep && store.contractId ? (
              <Button className={`${tall} max-sm:flex-1`} onClick={() => open("give")}>
                {copy.give}
              </Button>
            ) : null}
            {store.can.ask ? (
              <Button
                className={`${tall} max-sm:flex-1`}
                variant={store.can.keep ? "outline" : "default"}
                onClick={() => open("ask")}
              >
                {copy.ask}
              </Button>
            ) : null}
            <div className="contents max-sm:grid max-sm:w-full max-sm:grid-cols-2 max-sm:gap-2 max-sm:empty:hidden">
              {others
                .filter((one) => one.show)
                .map((one) => (
                  <Button
                    key={one.key}
                    className={`${tall} max-sm:h-auto max-sm:py-1.5 max-sm:whitespace-normal`}
                    variant="outline"
                    disabled={start.busy}
                    onClick={one.run}
                  >
                    {one.label}
                  </Button>
                ))}
            </div>
          </div>
        ) : null}
        {done ? (
          <NoteLine
            note={{ tone: [copy.photoFailed, copy.wastePhotoFailed].includes(done) ? "bad" : "good", text: done }}
          />
        ) : null}
        {start.note?.tone === "bad" ? <NoteLine note={start.note} /> : null}
      </div>

      {counting ? (
        <PageSection title={copy.countSheet}>
          <CountSheet
            key={`${counting.id}-${counting.recordVersion}`}
            locale={locale}
            page={page}
            count={counting}
            onDone={setDone}
          />
        </PageSection>
      ) : null}

      {explaining ? (
        <PageSection title={copy.countsTitle}>
          <ul className="-my-3">
            <CountRow
              key={`${explaining.id}-${explaining.recordVersion}`}
              locale={locale}
              page={page}
              row={explaining}
            />
          </ul>
        </PageSection>
      ) : null}

      {page.waitingOnMe.length > 0 ? (
        <PageSection title={copy.waitingTitle}>
          <ul className="-my-2">
            {page.waitingOnMe.map((item) => (
              <li
                key={`${item.code}-${item.id}`}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-1 text-sm not-last:border-b"
              >
                <span className="min-w-0 flex-1 basis-56 font-medium">
                  {put(copy.codes[item.code], { number: amount(item.number, locale) })}
                </span>
                <Button asChild variant="outline" className={tall}>
                  <a href={`#stock-${item.id}`}>
                    {copy.see}
                    <span className="sr-only">
                      {" "}
                      {put(copy.codes[item.code], { number: amount(item.number, locale) })}
                    </span>
                  </a>
                </Button>
              </li>
            ))}
          </ul>
        </PageSection>
      ) : null}

      <StoreWarnings locale={locale} page={page} />

      {page.useQuestions.length > 0 ? (
        <PageSection title={copy.useQuestions}>
          <Rows
            rows={page.useQuestions}
            locale={locale}
            empty=""
            render={(row) => (
              <UseQuestionRow
                key={`${row.id}-${row.recordVersion}`}
                locale={locale}
                materials={page.materials}
                row={row}
              />
            )}
          />
        </PageSection>
      ) : null}

      {page.moveRequests.length > 0 ? (
        <PageSection title={copy.moveRequestsTitle}>
          <Rows
            rows={page.moveRequests}
            locale={locale}
            empty=""
            render={(row) => (
              <RequestRow
                key={`${row.id}-${row.recordVersion}`}
                locale={locale}
                page={page}
                row={row}
                onSend={(request) => {
                  setDone("");
                  setForm({ kind: "send", request });
                }}
              />
            )}
          />
        </PageSection>
      ) : null}

      <PageSection title={copy.storeHas}>
        {page.balancesHidden ? <p className="text-muted-foreground mb-4 text-sm">{copy.hiddenHelp}</p> : null}
        {held.length === 0 ? (
          <div>
            <p className="font-medium">{copy.storeEmpty}</p>
            {store.can.keep ? <p className="text-muted-foreground text-sm">{copy.storeEmptyHelp}</p> : null}
          </div>
        ) : (
          <ul className="-my-3">
            {held.map((material) => (
              <MaterialRow
                key={material.id}
                locale={locale}
                page={page}
                material={material}
                onCount={() => open("count", material.id)}
              />
            ))}
          </ul>
        )}
      </PageSection>

      {store.contractId ? (
        <PageSection title={copy.issuesTitle}>
          <Rows
            rows={page.issues}
            locale={locale}
            empty={copy.issuesEmpty}
            render={(issue) => (
              <IssueRow key={`${issue.id}-${issue.recordVersion}`} locale={locale} page={page} issue={issue} />
            )}
          />
        </PageSection>
      ) : null}

      <PageSection title={copy.receiptsTitle}>
        <Rows
          rows={page.receipts}
          locale={locale}
          empty={copy.receiptsEmpty}
          render={(receipt) => (
            <ReceiptRow key={`${receipt.id}-${receipt.recordVersion}`} locale={locale} page={page} receipt={receipt} />
          )}
        />
      </PageSection>

      {page.moves.length > 0 ? (
        <PageSection title={copy.movesTitle}>
          <Rows
            rows={page.moves}
            locale={locale}
            empty=""
            render={(row) => <MoveRow key={`${row.id}-${row.recordVersion}`} locale={locale} page={page} row={row} />}
          />
        </PageSection>
      ) : null}

      {page.returns.length > 0 ? (
        <PageSection title={copy.returnsTitle}>
          <Rows
            rows={page.returns}
            locale={locale}
            empty=""
            render={(row) => <ReturnRow key={`${row.id}-${row.recordVersion}`} locale={locale} page={page} row={row} />}
          />
        </PageSection>
      ) : null}

      {listed.length > 0 ? (
        <PageSection title={copy.countsTitle}>
          <Rows
            rows={listed}
            locale={locale}
            empty=""
            render={(row) => <CountRow key={`${row.id}-${row.recordVersion}`} locale={locale} page={page} row={row} />}
          />
        </PageSection>
      ) : null}

      {page.waste.length > 0 ? (
        <PageSection title={copy.wasteTitle}>
          <Rows
            rows={page.waste}
            locale={locale}
            empty=""
            render={(row) => <WasteRow key={`${row.id}-${row.recordVersion}`} locale={locale} page={page} row={row} />}
          />
        </PageSection>
      ) : null}

      {store.contractId ? (
        <PageSection
          title={copy.planTitle}
          action={
            page.canSeePlan ? (
              <Button asChild variant="outline" className={tall}>
                <Link href={`/dashboard/company/stock/planned-use/${store.contractId}`}>{copy.plannedUse}</Link>
              </Button>
            ) : undefined
          }
        >
          <StorePlan locale={locale} page={page} />
        </PageSection>
      ) : null}
    </>
  );
}
