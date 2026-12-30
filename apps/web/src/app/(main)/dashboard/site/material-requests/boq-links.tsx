"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";
import {
  type LibraryItem,
  type MaterialRequestBoard,
  materialRequestError,
  materialRequestsCopy,
  quantityText,
  type WorkItem,
} from "@/lib/purchasing/material-requests";
import { sendPurchasing } from "@/lib/purchasing/send";

const PAGE = 20;
const RESULTS = 8;

const nameOf = (item: { nameEn: string | null; nameAr: string | null }, locale: DashboardLocale) =>
  (locale === "ar" ? (item.nameAr ?? item.nameEn) : (item.nameEn ?? item.nameAr)) ?? "";

const holds = (text: string, query: string) => text.toLowerCase().includes(query.trim().toLowerCase());

/**
 * Links each BOQ line to a library item so the need can be worked out (spec 364). A person always picks the item;
 * nothing is guessed. Site Managers use this too, so it shows names and quantities and never a cost.
 */
export function BoqLinks({
  locale,
  base,
  workItems,
  onSaved,
}: {
  locale: DashboardLocale;
  base: string;
  workItems: readonly WorkItem[];
  onSaved: (board: MaterialRequestBoard) => void;
}) {
  const all = materialRequestsCopy[locale];
  const copy = all.links;
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);
  const [library, setLibrary] = useState<LibraryItem[] | null>(null);
  const [itemQuery, setItemQuery] = useState("");
  const [confirming, setConfirming] = useState<LibraryItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const found = workItems.filter((item) => holds(`${item.code} ${item.description}`, query));
  const candidates = (library ?? [])
    .filter((item) => item.materials.length > 0)
    .filter((item) => holds(`${item.code} ${item.nameEn ?? ""} ${item.nameAr ?? ""}`, itemQuery));

  async function openPicker(id: string) {
    setOpen(id);
    setItemQuery("");
    setConfirming(null);
    setError(null);
    if (library) return;
    const response = await fetch(`${base}/library-items`, { cache: "no-store" }).catch(() => null);
    const body = (await response?.json().catch(() => null)) as { data?: { items?: LibraryItem[] } } | null;
    if (response?.ok && Array.isArray(body?.data?.items)) setLibrary(body.data.items);
    else setError(materialRequestError(response?.status ?? 0, undefined, all));
  }

  async function save(workItem: WorkItem, item: LibraryItem | null, unitsConfirmed: boolean) {
    setBusy(true);
    setError(null);
    const result = await sendPurchasing<MaterialRequestBoard>(`${base}/boq-link`, "PUT", {
      workItemId: workItem.id,
      rateItemId: item?.id ?? null,
      unitsConfirmed,
    });
    setBusy(false);
    if (result.ok) {
      setOpen(null);
      setConfirming(null);
      onSaved(result.data);
    } else if (result.code === "UNITS_DIFFER") setConfirming(item);
    else setError(materialRequestError(result.status, result.code, all));
  }

  return (
    <section className="grid gap-4 border-t pt-6" aria-labelledby="boq-links-title">
      <div className="grid gap-1">
        <h2 id="boq-links-title" className="text-lg font-semibold">
          {copy.title}
        </h2>
        <p className="text-muted-foreground max-w-prose text-sm">{copy.intro}</p>
      </div>
      {workItems.length > PAGE ? (
        <Input
          type="search"
          className="max-w-md"
          aria-label={copy.find}
          placeholder={copy.find}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setLimit(PAGE);
          }}
        />
      ) : null}
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
      <ul className="divide-y border-y">
        {found.slice(0, limit).map((item) => (
          <li key={item.id} className="grid gap-3 py-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="grid min-w-0 flex-1 basis-72 gap-1 text-sm">
                <p className="font-medium">
                  <bdi dir="ltr">{item.code}</bdi>
                  {" · "}
                  <bdi dir="auto">{oneLanguage(item.description, locale)}</bdi>
                </p>
                <p className="text-muted-foreground">
                  {item.link
                    ? interpolate(copy.linkedTo, { code: item.link.code, name: nameOf(item.link, locale) })
                    : copy.notLinked}
                </p>
                {item.link && !item.signedQuantity ? <p>{copy.noQuantity}</p> : null}
                {item.materials?.map((material) => (
                  <p key={`${material.name}|${material.unit}`}>
                    {interpolate(all.form.needRow, {
                      name: material.name,
                      need: quantityText(material.need, locale),
                      asked: quantityText(material.askedBefore, locale),
                      unit: material.unit,
                    })}
                  </p>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-expanded={open === item.id}
                  onClick={() => (open === item.id ? setOpen(null) : void openPicker(item.id))}
                >
                  {open === item.id ? all.close : item.link ? copy.change : copy.link}
                </Button>
                {item.link ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => void save(item, null, false)}
                  >
                    {copy.remove}
                  </Button>
                ) : null}
              </div>
            </div>
            {open === item.id && confirming ? (
              <div className="border-warning bg-warning-bg grid gap-3 rounded-lg border p-4 text-sm" role="alert">
                <p className="font-semibold">{copy.unitsTitle}</p>
                <p>{interpolate(copy.unitsText, { boq: item.unit ?? "", item: confirming.unit })}</p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" disabled={busy} onClick={() => void save(item, confirming, true)}>
                    {copy.unitsConfirm}
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => setConfirming(null)}>
                    {all.keep}
                  </Button>
                </div>
              </div>
            ) : null}
            {open === item.id && !confirming && !library && !error ? <p className="text-sm">{copy.loading}</p> : null}
            {open === item.id && !confirming && library ? (
              <div className="bg-muted/50 grid gap-3 rounded-lg p-4">
                <Input
                  type="search"
                  className="bg-background max-w-md"
                  aria-label={copy.findItem}
                  placeholder={copy.findItem}
                  value={itemQuery}
                  onChange={(event) => setItemQuery(event.target.value)}
                />
                {candidates.length === 0 ? <p className="text-sm">{copy.noItems}</p> : null}
                <ul className="grid gap-2">
                  {candidates.slice(0, RESULTS).map((candidate) => (
                    <li key={candidate.id} className="flex flex-wrap items-center justify-between gap-3 text-sm">
                      <span className="min-w-0 flex-1 basis-60">
                        <span className="font-medium">
                          <bdi dir="ltr">{candidate.code}</bdi>
                          {" · "}
                          <bdi dir="auto">{nameOf(candidate, locale)}</bdi>
                        </span>
                        <span className="text-muted-foreground block">
                          <bdi dir="auto">{candidate.unit}</bdi>
                          {" · "}
                          <bdi dir="auto">{candidate.materials.join(locale === "ar" ? "، " : ", ")}</bdi>
                        </span>
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void save(item, candidate, false)}
                      >
                        {copy.use}
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      {found.length > limit ? (
        <Button type="button" variant="outline" className="w-fit" onClick={() => setLimit((current) => current + PAGE)}>
          {copy.more}
        </Button>
      ) : null}
    </section>
  );
}
