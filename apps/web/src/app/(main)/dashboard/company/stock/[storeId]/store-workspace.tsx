"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { PageSection } from "@/components/app/page-frame";
import { Button } from "@/components/ui/button";
import { amount, STOCK_TIME_ZONE, type StorePage } from "@/lib/company/stock";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { put, stockCopy } from "@/lib/i18n/stock-copy";
import { OUTBOX_UPDATED, phoneIsOffline } from "@/lib/offline/client";

import { SiteOutboxList } from "../../../site/site-outbox";
import { NoteLine, tall } from "../stock-parts";
import { CountForm, DeliveryForm, IssueForm, type StockForm } from "./store-forms";
import { StorePlan } from "./store-plan";
import { IssueRow, MaterialRow, ReceiptRow } from "./store-records";

const FIRST = 10;

/** The first rows at once, the rest on one press. A row a link points at is never left out. */
function Rows<T extends { id: string }>({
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
  const [form, setForm] = useState<{ kind: StockForm; materialId?: string } | null>(null);
  const [done, setDone] = useState("");
  const [offline, setOffline] = useState(false);
  const formArea = useRef<HTMLDivElement>(null);
  const held = page.materials.filter((material) => material.quantity !== null);
  const countable = page.materials.some((material) => material.active && material.canCount);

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
  };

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
            {store.can.keep && countable ? (
              <Button className={`${tall} max-sm:flex-1`} variant="outline" onClick={() => open("count")}>
                {copy.countHere}
              </Button>
            ) : null}
          </div>
        ) : null}
        {done ? <NoteLine note={{ tone: done === copy.photoFailed ? "bad" : "good", text: done }} /> : null}
      </div>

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

      <PageSection title={copy.storeHas}>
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

      {store.contractId ? (
        <PageSection title={copy.planTitle}>
          <StorePlan locale={locale} page={page} />
        </PageSection>
      ) : null}
    </>
  );
}
