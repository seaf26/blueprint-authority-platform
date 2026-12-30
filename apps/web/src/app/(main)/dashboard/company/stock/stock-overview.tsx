"use client";

import { useState } from "react";

import Link from "next/link";

import { PageSection } from "@/components/app/page-frame";
import { StatusBadge } from "@/components/app/status-badge";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  amount,
  materialName,
  quantityFrom,
  type StockOverview,
  type StockPlace,
  type StockStore,
} from "@/lib/company/stock";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";
import { put, stockCopy } from "@/lib/i18n/stock-copy";

import { box, Check, Field, MaterialForm, NoteLine, QuantityInput, tall, useStockSend } from "./stock-parts";

function StoreForm({
  locale,
  places,
  store,
  onDone,
}: {
  locale: DashboardLocale;
  places: StockPlace[];
  store: StockStore | null;
  onDone: () => void;
}) {
  const { copy, busy, note, send } = useStockSend(locale);
  const [place, setPlace] = useState(places[0]?.contractId ?? "main");
  const [name, setName] = useState(store?.name ?? "");
  const [location, setLocation] = useState(store?.location ?? "");
  const [active, setActive] = useState(store?.active ?? true);

  async function submit() {
    const body = { name: name.trim(), location: location.trim() || null };
    const sent = store
      ? await send(`/stores/${store.id}`, "PUT", { ...body, active, recordVersion: store.recordVersion })
      : await send("/stores", "POST", {
          ...body,
          kind: place === "main" ? "main" : "site",
          contractId: place === "main" ? null : place,
        });
    if (sent.status === "saved") onDone();
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="grid gap-3 md:grid-cols-3">
        {store ? null : (
          <Field label={copy.place}>
            <select className={box} value={place} onChange={(e) => setPlace(e.target.value)}>
              {places.map((one) => (
                <option key={one.contractId ?? "main"} value={one.contractId ?? "main"}>
                  {one.kind === "main" ? copy.mainPlace : oneLanguage(one.projectLabel, locale)}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label={copy.storeName}>
          <input
            className={box}
            dir="auto"
            required
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field label={copy.location}>
          <input
            className={box}
            dir="auto"
            maxLength={200}
            value={location}
            onChange={(e) => setLocation(e.target.value)}
          />
        </Field>
      </div>
      {store ? (
        <Check label={copy.storeOpenToggle} help={copy.storeCloseHelp} checked={active} onChange={setActive} />
      ) : null}
      <NoteLine note={note} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className={tall} disabled={busy}>
          {busy ? copy.saving : copy.save}
        </Button>
        <Button type="button" variant="outline" className={tall} disabled={busy} onClick={onDone}>
          {copy.cancel}
        </Button>
      </div>
    </form>
  );
}

/** Spec 372: up to this loss the Site Manager is enough; above it the Contractor Director approves too. */
function LimitSection({ locale, overview }: { locale: DashboardLocale; overview: StockOverview }) {
  const { copy, busy, note, setNote, send } = useStockSend(locale);
  const { lossLimitPct, recordVersion } = overview.settings;
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(String(lossLimitPct ?? ""));

  async function submit() {
    const pct = typed.trim() === "" ? null : quantityFrom(typed);
    if (typed.trim() !== "" && (pct === null || pct > 100))
      return setNote({ tone: "bad", text: copy.errors.VALIDATION_FAILED });
    const sent = await send("/settings", "PUT", { lossLimitPct: pct, recordVersion });
    if (sent.status === "saved") setOpen(false);
  }

  return (
    <PageSection
      title={copy.limitTitle}
      action={
        open ? undefined : (
          <Button
            variant="outline"
            className={tall}
            onClick={() => {
              setTyped(String(lossLimitPct ?? ""));
              setNote(null);
              setOpen(true);
            }}
          >
            {copy.limitChange}
          </Button>
        )
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm">
          {lossLimitPct === null ? copy.limitNone : put(copy.limitSet, { pct: amount(lossLimitPct, locale) })}
        </p>
        {open ? (
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <div className="max-w-md">
              <Field label={copy.limitLabel} help={copy.limitHelp}>
                <QuantityInput value={typed} unit={locale === "ar" ? "٪" : "%"} required={false} onChange={setTyped} />
              </Field>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" className={tall} disabled={busy}>
                {busy ? copy.saving : copy.save}
              </Button>
              <Button type="button" variant="outline" className={tall} disabled={busy} onClick={() => setOpen(false)}>
                {copy.cancel}
              </Button>
            </div>
          </form>
        ) : null}
        <NoteLine note={note} />
      </div>
    </PageSection>
  );
}

export function StockOverviewBoard({ locale, overview }: { locale: DashboardLocale; overview: StockOverview }) {
  const copy = stockCopy[locale];
  const { stores, materials, can } = overview;
  // Sites first: a store is nearly always opened for a site.
  const places = [...overview.places].sort((a, b) => Number(a.kind === "main") - Number(b.kind === "main"));
  const [opening, setOpening] = useState(false);
  const [changing, setChanging] = useState<string | null>(null);
  // "new", a material's id, or nothing open.
  const [editing, setEditing] = useState<string | null>(null);
  const edited = materials.find((material) => material.id === editing) ?? null;

  return (
    <>
      {can.openStores && places.length > 0 ? (
        opening ? (
          <PageSection title={copy.openStore}>
            <p className="text-muted-foreground mb-4 text-sm">{copy.openStoreHelp}</p>
            <StoreForm locale={locale} places={places} store={null} onDone={() => setOpening(false)} />
          </PageSection>
        ) : stores.length > 0 ? (
          <div>
            <Button className={tall} onClick={() => setOpening(true)}>
              {copy.openStore}
            </Button>
          </div>
        ) : null
      ) : null}

      {stores.length === 0 && !opening ? (
        <EmptyState
          title={copy.noStores}
          description={can.openStores ? copy.noStoresAdmin : copy.noStoresOther}
          action={
            can.openStores && places.length > 0 ? (
              <Button className={tall} onClick={() => setOpening(true)}>
                {copy.openStore}
              </Button>
            ) : undefined
          }
        />
      ) : null}

      {stores.length > 0 ? (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {stores.map((store) => (
            <li key={store.id} className={changing === store.id ? "sm:col-span-2 lg:col-span-3" : undefined}>
              <Card className="h-full">
                <CardHeader>
                  <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                    <bdi>{store.name}</bdi>
                    {store.active ? null : <StatusBadge status="pending">{copy.closed}</StatusBadge>}
                  </CardTitle>
                  <p className="text-muted-foreground text-sm">
                    {store.kind === "main" ? (
                      copy.mainStore
                    ) : (
                      <bdi>{oneLanguage(store.projectLabel, locale) ?? copy.siteStore}</bdi>
                    )}
                    {store.location ? (
                      <>
                        {" · "}
                        <bdi>{store.location}</bdi>
                      </>
                    ) : null}
                  </p>
                </CardHeader>
                <CardContent className="mt-auto flex flex-col gap-3">
                  {changing === store.id ? (
                    <StoreForm locale={locale} places={[]} store={store} onDone={() => setChanging(null)} />
                  ) : (
                    <>
                      <p className="text-sm">
                        {store.keepers.length > 0 ? (
                          put(copy.keptBy, { names: store.keepers.join(locale === "ar" ? "، " : ", ") })
                        ) : (
                          <>
                            <span className="text-warning font-medium">{`\u25B2 ${copy.noKeeper}`}</span>
                            {store.can.change ? (
                              <Link
                                className="ms-2 inline-flex min-h-11 items-center underline underline-offset-4"
                                href="/dashboard/access"
                                prefetch={false}
                              >
                                {copy.giveRole}
                              </Link>
                            ) : null}
                          </>
                        )}
                      </p>
                      {store.waitingOnMe > 0 ? (
                        <p className="text-sm font-medium">
                          {put(copy.waiting, { count: amount(store.waitingOnMe, locale) })}
                        </p>
                      ) : null}
                      <div className="flex flex-wrap gap-2">
                        <Button asChild className={tall} variant={store.waitingOnMe > 0 ? "default" : "outline"}>
                          <Link href={`/dashboard/company/stock/${store.id}`} prefetch={false}>
                            {copy.openPage}
                          </Link>
                        </Button>
                        {store.can.change ? (
                          <Button variant="ghost" className={tall} onClick={() => setChanging(store.id)}>
                            {copy.changeStore}
                          </Button>
                        ) : null}
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      ) : null}

      <PageSection
        title={copy.haveNow}
        action={
          can.editMaterials && editing === null ? (
            <Button variant="outline" className={tall} onClick={() => setEditing("new")}>
              {copy.addMaterial}
            </Button>
          ) : undefined
        }
      >
        <div className="flex flex-col gap-4">
          {editing !== null && (editing === "new" || edited) ? (
            <MaterialForm key={editing} locale={locale} material={edited} onDone={() => setEditing(null)} />
          ) : null}
          {materials.length === 0 ? (
            <div>
              <p className="font-medium">{copy.noMaterials}</p>
              <p className="text-muted-foreground text-sm">{copy.noMaterialsHelp}</p>
            </div>
          ) : (
            <div className="relative overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b">
                    <th scope="col" className="py-2 pe-4 text-start font-medium">
                      {copy.material}
                    </th>
                    {stores.map((store) => (
                      <th key={store.id} scope="col" className="px-3 py-2 text-end font-medium">
                        <bdi>{store.name}</bdi>
                      </th>
                    ))}
                    {can.editMaterials ? (
                      <th scope="col">
                        <span className="sr-only">{copy.changeMaterial}</span>
                      </th>
                    ) : null}
                  </tr>
                </thead>
                <tbody>
                  {materials.map((material) => (
                    <tr key={material.id} className="border-b last:border-0">
                      <th scope="row" className="min-w-36 py-2 pe-4 text-start font-normal">
                        <bdi className="font-medium">{materialName(material, locale)}</bdi>{" "}
                        <bdi className="text-muted-foreground">({material.unit})</bdi>
                        {material.active ? null : (
                          <span className="text-muted-foreground block text-xs">{copy.notUsed}</span>
                        )}
                      </th>
                      {stores.map((store) => {
                        const held = material.balances.find((one) => one.storeId === store.id);
                        return (
                          <td key={store.id} className="px-3 py-2 text-end tabular-nums">
                            {held?.hidden ? (
                              <span className="text-muted-foreground text-xs">{copy.beingCounted}</span>
                            ) : (
                              amount(held?.quantity ?? null, locale)
                            )}
                            {held?.needsCount ? (
                              <span className="text-warning block text-xs font-medium">{`\u25B2 ${copy.needsCount}`}</span>
                            ) : null}
                            {held?.low ? (
                              <span className="text-warning block text-xs font-medium">{`\u25B2 ${copy.low}`}</span>
                            ) : null}
                            {held && held.onRoad > 0 ? (
                              <span className="text-muted-foreground block text-xs">
                                {put(copy.onRoad, { quantity: amount(held.onRoad, locale) })}
                              </span>
                            ) : null}
                            {held && held.onHold > 0 ? (
                              <span className="text-muted-foreground block text-xs">
                                {put(copy.onHold, { quantity: amount(held.onHold, locale) })}
                              </span>
                            ) : null}
                          </td>
                        );
                      })}
                      {can.editMaterials ? (
                        <td className="ps-2 text-end">
                          <Button variant="ghost" className={tall} onClick={() => setEditing(material.id)}>
                            {copy.changeMaterial}
                            <span className="sr-only"> {materialName(material, locale)}</span>
                          </Button>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </PageSection>

      {can.setLimit && stores.length > 0 ? <LimitSection locale={locale} overview={overview} /> : null}
    </>
  );
}
