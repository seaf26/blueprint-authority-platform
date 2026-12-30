"use client";

import { Fragment, useRef, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  type Buildup,
  type BuildupInput,
  type BuildupLineInput,
  boqCsvToLines,
  downloadCsv,
  fill,
  money,
  numberFrom,
  ratesCopy,
  sendRates,
  toCsv,
} from "@/lib/company/rates";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { BoqLineSuggestion, BoqSuggestPanel, type LineSuggestion } from "./boq-rate-suggestions";

const box = "h-9 w-full rounded-md border bg-background px-2 text-sm disabled:opacity-70";

type LineDraft = Omit<BuildupLineInput, "quantity" | "manualRate"> & { quantity: string; manualRate: string };

const toDraft = (line: BuildupLineInput): LineDraft => ({
  ...line,
  quantity: line.quantity === null ? "" : String(line.quantity),
  manualRate: line.manualRate === null ? "" : String(line.manualRate),
});

const round2 = (value: number) => Math.round(value * 100) / 100;

export function BuildupEditor({ locale, initial }: { locale: DashboardLocale; initial: Buildup }) {
  const copy = ratesCopy[locale];
  const router = useRouter();
  const [state, setState] = useState(initial);
  const [title, setTitle] = useState(initial.title);
  const [reference, setReference] = useState(initial.reference ?? "");
  const [currency, setCurrency] = useState(initial.currency);
  const [overhead, setOverhead] = useState(String(initial.overheadPct));
  const [profit, setProfit] = useState(String(initial.profitPct));
  const [lines, setLines] = useState<LineDraft[]>(initial.lines.map(toDraft));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  // Spec 355: AI suggestions by line position, each tied to the line's wording when it was made.
  const [suggested, setSuggested] = useState<Record<number, LineSuggestion>>({});
  const editable = state.canEdit;
  const items = new Map(state.items.map((item) => [item.id, item]));
  const factor = (1 + (numberFrom(overhead) ?? 0) / 100) * (1 + (numberFrom(profit) ?? 0) / 100);

  /** The same pricing as the API, so totals move while typing; the saved figures come back from the API. */
  const priced = lines.map((line) => {
    const item = line.rateItemId ? items.get(line.rateItemId) : undefined;
    const direct = item ? (item.cost?.total ?? null) : numberFrom(line.manualRate);
    const unitRate = direct === null ? null : round2(direct * factor);
    const quantity = numberFrom(line.quantity);
    const amount = unitRate === null || quantity === null ? null : round2(unitRate * quantity);
    return { direct, unitRate, quantity, amount, missing: Boolean(line.rateItemId) && !item };
  });
  const total = round2(priced.reduce((sum, line) => sum + (line.amount ?? 0), 0));
  const directTotal = round2(
    priced.reduce(
      (sum, line) => sum + (line.amount === null ? 0 : round2((line.direct ?? 0) * (line.quantity ?? 0))),
      0,
    ),
  );
  const unpriced = priced.filter((line) => line.amount === null).length;

  const setLine = (index: number, patch: Partial<LineDraft>) =>
    setLines((list) => list.map((line, at) => (at === index ? { ...line, ...patch } : line)));

  /** A suggestion still applies only while its line keeps the same wording and has no rate item. */
  const openSuggestions = Object.fromEntries(
    Object.entries(suggested).filter(
      ([at, item]) => lines[Number(at)]?.description === item.description && !lines[Number(at)]?.rateItemId,
    ),
  ) as Record<number, LineSuggestion>;
  const dropSuggestion = (index: number) =>
    setSuggested((all) => Object.fromEntries(Object.entries(all).filter(([at]) => Number(at) !== index)));
  function acceptSuggestions(indexes: number[]) {
    const chosen = new Map<number, LineSuggestion>();
    for (const index of indexes)
      if (openSuggestions[index]?.kind === "match") chosen.set(index, openSuggestions[index]);
    setLines((list) =>
      list.map((line, at) => {
        const item = chosen.get(at);
        return item?.kind === "match"
          ? { ...line, rateItemId: item.rateItemId, manualRate: "", unit: line.unit?.trim() ? line.unit : item.unit }
          : line;
      }),
    );
    setSuggested((all) => Object.fromEntries(Object.entries(all).filter(([at]) => !chosen.has(Number(at)))));
  }

  function input(): BuildupInput {
    return {
      title: title.trim(),
      reference: reference.trim() || null,
      currency: currency.trim().toUpperCase(),
      overheadPct: numberFrom(overhead) ?? 0,
      profitPct: numberFrom(profit) ?? 0,
      lines: lines.map((line) => ({
        ref: line.ref?.trim() || null,
        description: line.description.trim(),
        unit: line.unit?.trim() || null,
        quantity: numberFrom(line.quantity),
        rateItemId: line.rateItemId,
        manualRate: line.rateItemId ? null : numberFrom(line.manualRate),
      })),
    };
  }

  async function save() {
    setBusy(true);
    setMessage(null);
    const result = await sendRates<Buildup>(
      `/api/company/price-buildups/${state.id}`,
      "PUT",
      { buildup: input(), recordVersion: state.recordVersion },
      copy,
    );
    setBusy(false);
    if (!result.ok) {
      setMessage({ tone: "error", text: result.error });
      return;
    }
    setState(result.data);
    setLines(result.data.lines.map(toDraft));
    setMessage({ tone: "ok", text: copy.saved });
  }

  async function remove() {
    if (!window.confirm(copy.removeBuildupConfirm)) return;
    setBusy(true);
    const result = await sendRates(
      `/api/company/price-buildups/${state.id}/remove`,
      "POST",
      { recordVersion: state.recordVersion },
      copy,
    );
    setBusy(false);
    if (result.ok) router.push("/dashboard/company/price-buildups");
    else setMessage({ tone: "error", text: result.error });
  }

  async function importBoq(file: File) {
    const parsed = boqCsvToLines(await file.text());
    if (!parsed.ok) {
      setMessage({ tone: "error", text: fill(copy.boqFailed, { line: parsed.line }) });
      return;
    }
    setLines((list) => [...list, ...parsed.lines.map(toDraft)].slice(0, 500));
    setMessage(null);
  }

  function exportCsv() {
    const rows: (string | number | null)[][] = [
      ["item_code", "description", "unit", "quantity", "library_item", "direct_cost", "unit_rate", "amount"],
      ...lines.map((line, index) => [
        line.ref,
        line.description,
        line.unit,
        priced[index].quantity,
        line.rateItemId ? (items.get(line.rateItemId)?.code ?? null) : null,
        priced[index].direct,
        priced[index].unitRate,
        priced[index].amount,
      ]),
      [null, copy.directTotal, null, null, null, null, null, directTotal],
      [null, copy.withMarkup, null, null, null, null, null, total],
    ];
    downloadCsv(`${title.trim().replace(/[^\p{L}\p{N}._-]+/gu, "-") || "price-buildup"}.csv`, toCsv(rows));
  }

  return (
    <div className="flex flex-col gap-4">
      {editable ? null : <p className="rounded-md border border-dashed p-3 text-sm">{copy.readOnly}</p>}
      <Card>
        <CardContent className="grid gap-3 pt-6 md:grid-cols-6">
          <label className="flex flex-col gap-1 text-sm md:col-span-2">
            {copy.title}
            <input
              className={box}
              dir="auto"
              disabled={!editable}
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {copy.reference}
            <input
              className={box}
              dir="auto"
              disabled={!editable}
              maxLength={120}
              value={reference}
              onChange={(e) => setReference(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {copy.currency}
            <input
              className={box}
              dir="ltr"
              disabled={!editable}
              maxLength={3}
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {copy.overheadPct}
            <input
              className={box}
              dir="ltr"
              disabled={!editable}
              inputMode="decimal"
              value={overhead}
              onChange={(e) => setOverhead(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {copy.profitPct}
            <input
              className={box}
              dir="ltr"
              disabled={!editable}
              inputMode="decimal"
              value={profit}
              onChange={(e) => setProfit(e.target.value)}
            />
          </label>
          <p className="text-muted-foreground text-xs md:col-span-6">{copy.rateNote}</p>
        </CardContent>
      </Card>

      {editable ? (
        <BoqSuggestPanel
          buildupId={state.id}
          lines={lines}
          locale={locale}
          onAcceptAll={() => acceptSuggestions(Object.keys(openSuggestions).map(Number))}
          onClear={() => setSuggested({})}
          onResult={(found) => setSuggested((all) => ({ ...all, ...found }))}
          open={openSuggestions}
        />
      ) : null}
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full min-w-[60rem] text-sm">
          <thead className="bg-muted/50">
            <tr>
              <th className="w-24 px-2 py-2 text-start font-medium">{copy.ref}</th>
              <th className="px-2 py-2 text-start font-medium">{copy.description}</th>
              <th className="w-20 px-2 py-2 text-start font-medium">{copy.unit}</th>
              <th className="w-28 px-2 py-2 text-start font-medium">{copy.qty}</th>
              <th className="w-56 px-2 py-2 text-start font-medium">{copy.rateItem}</th>
              <th className="w-28 px-2 py-2 text-start font-medium">{copy.manualRate}</th>
              <th className="w-28 px-2 py-2 text-end font-medium">{copy.unitRate}</th>
              <th className="w-32 px-2 py-2 text-end font-medium">{copy.amount}</th>
              <th className="w-10 px-2 py-2" />
            </tr>
          </thead>
          <tbody>
            {lines.map((line, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: lines have no identity of their own; the position is the line.
              <Fragment key={index}>
                <tr className="border-t align-top">
                  <td className="px-1 py-1">
                    <input
                      className={box}
                      dir="ltr"
                      aria-label={copy.ref}
                      disabled={!editable}
                      maxLength={40}
                      value={line.ref ?? ""}
                      onChange={(e) => setLine(index, { ref: e.target.value })}
                    />
                  </td>
                  <td className="px-1 py-1">
                    <input
                      className={box}
                      dir="auto"
                      aria-label={copy.description}
                      disabled={!editable}
                      maxLength={300}
                      value={line.description}
                      onChange={(e) => setLine(index, { description: e.target.value })}
                    />
                    {priced[index].missing ? (
                      <span className="text-destructive text-xs">{copy.missingItem}</span>
                    ) : null}
                  </td>
                  <td className="px-1 py-1">
                    <input
                      className={box}
                      dir="auto"
                      aria-label={copy.unit}
                      disabled={!editable}
                      maxLength={20}
                      value={line.unit ?? ""}
                      onChange={(e) => setLine(index, { unit: e.target.value })}
                    />
                  </td>
                  <td className="px-1 py-1">
                    <input
                      className={box}
                      dir="ltr"
                      aria-label={copy.qty}
                      disabled={!editable}
                      inputMode="decimal"
                      value={line.quantity}
                      onChange={(e) => setLine(index, { quantity: e.target.value })}
                    />
                  </td>
                  <td className="px-1 py-1">
                    <select
                      className={box}
                      aria-label={copy.rateItem}
                      dir="ltr"
                      disabled={!editable}
                      value={line.rateItemId ?? ""}
                      onChange={(e) => {
                        const item = items.get(e.target.value);
                        setLine(index, {
                          rateItemId: e.target.value || null,
                          unit: line.unit?.trim() ? line.unit : (item?.unit ?? line.unit),
                        });
                      }}
                    >
                      <option value="">{copy.none}</option>
                      {state.items.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.code} · {item.description.slice(0, 40)}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-1 py-1">
                    <input
                      className={box}
                      dir="ltr"
                      aria-label={copy.manualRate}
                      disabled={!editable || Boolean(line.rateItemId)}
                      inputMode="decimal"
                      value={line.rateItemId ? "" : line.manualRate}
                      placeholder={line.rateItemId ? money(priced[index].direct, locale) : ""}
                      onChange={(e) => setLine(index, { manualRate: e.target.value })}
                    />
                  </td>
                  <td className="px-2 py-2 text-end">{money(priced[index].unitRate, locale)}</td>
                  <td className="px-2 py-2 text-end font-medium">{money(priced[index].amount, locale)}</td>
                  <td className="px-1 py-1">
                    {editable ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`${copy.remove} ${index + 1}`}
                        onClick={() => setLines((list) => list.filter((_, at) => at !== index))}
                      >
                        ×
                      </Button>
                    ) : null}
                  </td>
                </tr>
                {editable && openSuggestions[index] ? (
                  <tr>
                    <td className="px-1 pb-2" colSpan={9}>
                      <BoqLineSuggestion
                        locale={locale}
                        onAccept={() => acceptSuggestions([index])}
                        onIgnore={() => dropSuggestion(index)}
                        suggestion={openSuggestions[index]}
                      />
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t">
              <td colSpan={7} className="px-2 py-2 text-end">
                {copy.directTotal}
              </td>
              <td className="px-2 py-2 text-end">
                <bdi dir="ltr">
                  {currency} {money(directTotal, locale)}
                </bdi>
              </td>
              <td />
            </tr>
            <tr className="bg-muted/40 border-t">
              <td colSpan={7} className="px-2 py-2 text-end font-semibold">
                {copy.withMarkup}
                {unpriced ? (
                  <span className="text-muted-foreground ms-2 text-xs font-normal">
                    ({copy.unpriced}: {unpriced})
                  </span>
                ) : null}
              </td>
              <td className="px-2 py-2 text-end font-semibold">
                <bdi dir="ltr">
                  {currency} {money(total, locale)}
                </bdi>
              </td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>

      {message ? (
        <p
          role={message.tone === "error" ? "alert" : "status"}
          className={message.tone === "error" ? "text-destructive text-sm" : "text-sm"}
        >
          {message.text}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {editable ? (
          <>
            <Button type="button" disabled={busy} onClick={() => void save()}>
              {busy ? copy.saving : copy.save}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={lines.length >= 500}
              onClick={() =>
                setLines((list) => [
                  ...list,
                  { ref: null, description: "", unit: null, quantity: "", rateItemId: null, manualRate: "" },
                ])
              }
            >
              {copy.addLine}
            </Button>
            <Button type="button" variant="outline" onClick={() => fileInput.current?.click()}>
              {copy.pasteBoq}
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void importBoq(file);
              }}
            />
          </>
        ) : null}
        <Button type="button" variant="outline" onClick={exportCsv}>
          {copy.exportCsv}
        </Button>
        <Button asChild variant="outline">
          <Link href={`/dashboard/company/price-buildups/${state.id}/print`}>{copy.print}</Link>
        </Button>
        {editable ? (
          <Button type="button" variant="ghost" disabled={busy} onClick={() => void remove()}>
            {copy.remove}
          </Button>
        ) : null}
      </div>
      {editable ? <p className="text-muted-foreground text-xs">{copy.pasteBoqHint}</p> : null}
    </div>
  );
}
