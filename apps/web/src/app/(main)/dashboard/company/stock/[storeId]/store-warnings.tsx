"use client";

import { useState } from "react";

import { PageSection } from "@/components/app/page-frame";
import { StatusBadge, type StatusKey } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import {
  amount,
  askSuggestion,
  materialName,
  quantityFrom,
  STOCK_TIME_ZONE,
  type StockLow,
  type StockMoveRequest,
  type StockUseBy,
  type StoreMaterial,
} from "@/lib/company/stock";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";
import { formatProjectDate } from "@/lib/i18n/project-date";
import { put, stockCopy } from "@/lib/i18n/stock-copy";

import { Field, NoteLine, QuantityInput, tall, useStockSend } from "../stock-parts";
import { Lines, ReasonStep, Row, type RowProps, when } from "./store-records";
import { CloseDate } from "./store-warning-settings";

const REQUEST_BADGE: Record<StockMoveRequest["state"], StatusKey> = {
  asked: "pending",
  sent: "approved",
  declined: "rejected",
  cancelled: "pending",
};

/** "4 days", with the right Arabic form for one, two and more. */
const days = (count: number, locale: DashboardLocale) =>
  new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    style: "unit",
    unit: "day",
    unitDisplay: "long",
  }).format(count);

const place = (one: { name: string; projectLabel: string | null }, locale: DashboardLocale) =>
  one.projectLabel ? `${one.name} · ${oneLanguage(one.projectLabel, locale)}` : one.name;

/** A daily average needs no more than one decimal, unless it is less than one of the unit. */
const average = (value: number) => (value < 1 ? value : Math.round(value * 10) / 10);

/** What runs low and what is close to its use-by date. The daily bell notice opens the page here. */
export function StoreWarnings({ locale, page }: RowProps) {
  const copy = stockCopy[locale];
  const near = page.useBy.filter((one) => one.near);
  if (page.low.length === 0 && near.length === 0) return null;
  return (
    <div id={`stock-${page.store.id}`} className="flex scroll-mt-20 flex-col gap-6">
      {page.low.length > 0 ? (
        <PageSection title={copy.lowTitle}>
          <ul className="-my-3">
            {page.low.map((row) => (
              <LowRow key={row.materialId} locale={locale} page={page} row={row} />
            ))}
          </ul>
        </PageSection>
      ) : null}
      {near.length > 0 ? (
        <PageSection title={copy.useByTitle}>
          <p className="text-muted-foreground mb-4 text-sm">{copy.useByHelp}</p>
          <ul className="-my-3">
            {near.map((row) => (
              <UseByRow key={`${row.id}-${row.recordVersion}`} locale={locale} page={page} row={row} />
            ))}
          </ul>
        </PageSection>
      ) : null}
    </div>
  );
}

function LowRow({ locale, page, row }: RowProps & { row: StockLow }) {
  const copy = stockCopy[locale];
  const [asking, setAsking] = useState<string | null>(null);
  const material = page.materials.find((one) => one.id === row.materialId);
  const withUnit = (value: number) => `${amount(value, locale)} ${material?.unit ?? ""}`;
  const store = row.others.find((one) => one.id === asking);
  let lasts = "";
  if (row.quantity <= 0) lasts = copy.noneLeft;
  else if (row.useUnknown) lasts = copy.useUnknown[row.useUnknown];
  else if (row.daysLeft === 0) lasts = copy.lastsLess;
  else lasts = put(copy.lasts, { days: days(row.daysLeft ?? 0, locale) });

  return (
    <li className="flex flex-col gap-3 py-4 not-last:border-b">
      <div>
        <p className="font-medium">
          <bdi>{material ? materialName(material, locale) : ""}</bdi>
        </p>
        <p
          className={`text-sm ${row.useUnknown && row.quantity > 0 ? "text-muted-foreground" : "text-warning font-medium"}`}
        >
          {lasts}
        </p>
      </div>
      <dl className="grid max-w-md grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-sm">
        <dt>{copy.inStore}</dt>
        <dd className="text-end font-semibold tabular-nums">{withUnit(row.quantity)}</dd>
        <dt>{copy.lowest}</dt>
        <dd className="text-end tabular-nums">{withUnit(row.lowest)}</dd>
        {row.usedPerDay !== null ? (
          <>
            <dt>{page.store.kind === "main" ? copy.sentPerDay : copy.usedPerDay}</dt>
            <dd className="text-end tabular-nums">{withUnit(average(row.usedPerDay))}</dd>
          </>
        ) : null}
        {row.onRoad > 0 ? (
          <>
            <dt>{copy.onTheWay}</dt>
            <dd className="text-end tabular-nums">{withUnit(row.onRoad)}</dd>
          </>
        ) : null}
      </dl>
      {row.others.length > 0 ? (
        <div>
          <p className="text-sm font-medium">{copy.otherStores}</p>
          <ul>
            {row.others.map((one) => (
              <li key={one.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-1 text-sm">
                <span className="min-w-0 flex-1 basis-48">
                  <bdi>{place(one, locale)}</bdi>
                  <span className="text-muted-foreground block">
                    {one.quantity === null ? copy.beingCounted : withUnit(one.quantity)}
                    {one.low ? ` · ${copy.alsoLow}` : null}
                  </span>
                </span>
                {one.asked ? (
                  <span>{put(copy.askedFor, { quantity: withUnit(one.asked.quantity) })}</span>
                ) : asking === one.id ? null : (
                  <Button variant="outline" className={tall} onClick={() => setAsking(one.id)}>
                    {copy.askThisStore}
                    <span className="sr-only">
                      {" "}
                      {one.name}, {material ? materialName(material, locale) : ""}
                    </span>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : page.canAskStores ? (
        <p className="text-muted-foreground text-sm">{copy.noOtherStore}</p>
      ) : null}
      {store && !store.asked ? (
        <AskStoreForm
          key={store.id}
          locale={locale}
          page={page}
          row={row}
          store={store}
          material={material}
          onClose={() => setAsking(null)}
        />
      ) : null}
    </li>
  );
}

function AskStoreForm({
  locale,
  page,
  row,
  store,
  material,
  onClose,
}: RowProps & {
  row: StockLow;
  store: StockLow["others"][number];
  material: StoreMaterial | undefined;
  onClose: () => void;
}) {
  const { copy, busy, note, setNote, send } = useStockSend(locale);
  const [id] = useState(() => crypto.randomUUID());
  const [typed, setTyped] = useState(() => String(askSuggestion(row, store.quantity) ?? ""));

  async function submit() {
    const quantity = quantityFrom(typed);
    if (!quantity) return setNote({ tone: "bad", text: copy.errors.VALIDATION_FAILED });
    if (store.quantity !== null && quantity > store.quantity) {
      const held = `${amount(store.quantity, locale)} ${material?.unit ?? ""}`;
      return setNote({ tone: "bad", text: put(copy.askTooMuch, { store: store.name, quantity: held }) });
    }
    const sent = await send(`/stores/${page.store.id}/move-requests`, "POST", {
      id,
      fromStoreId: store.id,
      materialId: row.materialId,
      quantity,
    });
    if (sent.status === "saved") onClose();
  }

  return (
    <form
      className="bg-muted/40 flex flex-col gap-3 rounded-md p-3"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <Field
        label={put(copy.askStore, { store: store.name })}
        help={row.usedPerDay === null ? copy.askHelpLevel : copy.askHelp}
      >
        <QuantityInput value={typed} unit={material?.unit} onChange={setTyped} />
      </Field>
      <NoteLine note={note} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className={tall} disabled={busy}>
          {busy ? copy.saving : copy.sendRequest}
        </Button>
        <Button type="button" variant="outline" className={tall} disabled={busy} onClick={onClose}>
          {copy.cancel}
        </Button>
      </div>
    </form>
  );
}

function UseByRow({ locale, page, row }: RowProps & { row: StockUseBy }) {
  const { copy, busy, note, send } = useStockSend(locale);
  const material = page.materials.find((one) => one.id === row.materialId);
  const date = formatProjectDate(row.useBy, locale, STOCK_TIME_ZONE);
  let left = put(copy.useByIn, { days: days(row.daysLeft, locale) });
  if (row.daysLeft === 0) left = copy.useByToday;
  if (row.daysLeft < 0) left = put(copy.useByPast, { days: days(-row.daysLeft, locale) });
  return (
    <li className="flex flex-col gap-2 py-4 not-last:border-b">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-56">
          <p className="font-medium">
            <bdi>{material ? materialName(material, locale) : ""}</bdi>
          </p>
          <p className="text-sm">
            {put(copy.useByDate, { date })}
            {row.receiptNumber !== null
              ? ` · ${put(copy.delivery, { number: amount(row.receiptNumber, locale) })}`
              : null}
          </p>
          <p className={`text-sm font-medium ${row.daysLeft < 0 ? "text-destructive" : "text-warning"}`}>
            {`${row.daysLeft < 0 ? "!" : "\u25B2"} ${left}`}
          </p>
        </div>
        {row.can.close ? <CloseDate copy={copy} busy={busy} row={row} send={send} /> : null}
      </div>
      <NoteLine note={note} />
    </li>
  );
}

/** One store asked another for material. Sending it is the ordinary move, already filled in. */
export function RequestRow({
  locale,
  page,
  row,
  onSend,
}: RowProps & { row: StockMoveRequest; onSend: (request: StockMoveRequest) => void }) {
  const { copy, busy, note, send } = useStockSend(locale);
  const [declining, setDeclining] = useState(false);
  const material = page.materials.find((one) => one.id === row.materialId);
  const step = (name: string, body: Record<string, unknown> = {}) =>
    send(`/records/move-requests/${row.id}/${name}`, "POST", { ...body, recordVersion: row.recordVersion });
  return (
    <Row
      id={row.id}
      value={`${amount(row.quantity, locale)} ${material?.unit ?? ""}`}
      badge={<StatusBadge status={REQUEST_BADGE[row.state]}>{copy.moveRequestStates[row.state]}</StatusBadge>}
      title={
        <>
          <p className="font-medium">
            <bdi>{material ? materialName(material, locale) : ""}</bdi>
          </p>
          <p className="text-sm" dir="auto">
            {row.direction === "mine"
              ? put(copy.askedFrom, { store: place(row.from, locale) })
              : put(copy.askedByStore, { store: place(row.to, locale) })}
          </p>
        </>
      }
    >
      <Lines
        lines={[
          put(copy.moveRequest, { number: amount(row.number, locale) }),
          row.askedBy && put(copy.askedBy, { name: row.askedBy, when: when(row.askedAt, locale) }),
          row.answeredBy &&
            put(row.state === "cancelled" ? copy.cancelledBy : copy.answeredBy, {
              name: row.answeredBy,
              when: when(row.answeredAt, locale),
            }),
          row.declinedReason && put(copy.closedReason, { reason: row.declinedReason }),
        ]}
      />
      {declining ? (
        <ReasonStep
          label={copy.decline}
          question={copy.declineReason}
          busy={busy}
          cancel={copy.cancel}
          onSend={(reason) => void step("decline", { reason })}
          onCancel={() => setDeclining(false)}
        />
      ) : (
        <div className="flex flex-wrap gap-2 empty:hidden">
          {row.can.send ? (
            <Button className={tall} disabled={busy} onClick={() => onSend(row)}>
              {copy.sendIt}
            </Button>
          ) : null}
          {row.can.decline ? (
            <Button variant="outline" className={tall} disabled={busy} onClick={() => setDeclining(true)}>
              {copy.decline}
            </Button>
          ) : null}
          {row.can.cancel ? (
            <Button variant="ghost" className={tall} disabled={busy} onClick={() => void step("cancel")}>
              {copy.cancelRequest}
            </Button>
          ) : null}
        </div>
      )}
      <NoteLine note={note} />
    </Row>
  );
}
