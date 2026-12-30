"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { amount, materialName, quantityFrom, type StorePage } from "@/lib/company/stock";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";
import { put } from "@/lib/i18n/stock-copy";

import { box, Field, NoteLine, QuantityInput, tall, useStockSend } from "../stock-parts";

/** What each BOQ item should need, what it was given, and what the company's own rate library suggests. */
export function StorePlan({ locale, page }: { locale: DashboardLocale; page: StorePage }) {
  const { copy, busy, note, setNote, send } = useStockSend(locale);
  const [form, setForm] = useState<{ workItemId: string; materialId: string; quantity: string } | null>(null);
  const shown = page.work.filter((item) => item.uses.length > 0);
  const use = page.work
    .find((item) => item.id === form?.workItemId)
    ?.uses.find((one) => one.materialId === form?.materialId);
  const material = page.materials.find((one) => one.id === form?.materialId);

  async function save(workItemId: string, materialId: string, quantity: number | null, recordVersion: number) {
    const sent = await send(`/stores/${page.store.id}/plans`, "PUT", {
      workItemId,
      materialId,
      quantity,
      recordVersion,
    });
    if (sent.status === "saved") setForm(null);
  }

  return (
    <div className="flex flex-col gap-4">
      {page.store.can.plan ? <p className="text-muted-foreground text-sm">{copy.planHelp}</p> : null}
      {form ? (
        <form
          className="flex flex-col gap-4 rounded-lg border p-4"
          onSubmit={(event) => {
            event.preventDefault();
            const quantity = quantityFrom(form.quantity);
            if (!quantity) return setNote({ tone: "bad", text: copy.errors.VALIDATION_FAILED });
            void save(form.workItemId, form.materialId, quantity, use?.planVersion ?? 0);
          }}
        >
          <div className="grid gap-3 md:grid-cols-3">
            <Field label={copy.boqItem}>
              <select
                className={box}
                required
                value={form.workItemId}
                onChange={(e) => setForm({ ...form, workItemId: e.target.value })}
              >
                <option value="">{copy.choose}</option>
                {page.work.map((item) => (
                  <option key={item.id} value={item.id}>
                    {`${item.code} · ${oneLanguage(item.description, locale).slice(0, 90)}`}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={copy.material}>
              <select
                className={box}
                required
                value={form.materialId}
                onChange={(e) => setForm({ ...form, materialId: e.target.value })}
              >
                <option value="">{copy.choose}</option>
                {page.materials
                  .filter((one) => one.active)
                  .map((one) => (
                    <option key={one.id} value={one.id}>
                      {`${materialName(one, locale)} (${one.unit})`}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label={copy.planned}>
              <QuantityInput
                value={form.quantity}
                unit={material?.unit}
                onChange={(quantity) => setForm({ ...form, quantity })}
              />
            </Field>
          </div>
          {use?.suggested ? (
            <p className="flex flex-wrap items-center gap-2 text-sm">
              {put(copy.suggested, { quantity: `${amount(use.suggested, locale)} ${material?.unit ?? ""}` })}
              <Button
                type="button"
                variant="outline"
                className={tall}
                onClick={() => setForm({ ...form, quantity: String(use.suggested) })}
              >
                {copy.useSuggested}
              </Button>
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" className={tall} disabled={busy}>
              {busy ? copy.saving : copy.save}
            </Button>
            <Button
              type="button"
              variant="outline"
              className={tall}
              disabled={busy}
              onClick={() => {
                setNote(null);
                setForm(null);
              }}
            >
              {copy.cancel}
            </Button>
            {use && use.planned !== null ? (
              <Button
                type="button"
                variant="ghost"
                className={tall}
                disabled={busy}
                onClick={() => void save(form.workItemId, form.materialId, null, use.planVersion)}
              >
                {copy.removePlan}
              </Button>
            ) : null}
          </div>
        </form>
      ) : page.store.can.plan ? (
        <div>
          <Button
            variant="outline"
            className={tall}
            onClick={() => setForm({ workItemId: "", materialId: "", quantity: "" })}
          >
            {copy.planSet}
          </Button>
        </div>
      ) : null}
      <NoteLine note={note} />
      {shown.length === 0 ? <p className="text-sm">{copy.planEmpty}</p> : null}
      <ul>
        {shown.map((item) => (
          <li key={item.id} className="py-3 not-last:border-b">
            <p className="text-sm font-medium">
              <bdi>{item.code}</bdi> · <bdi>{oneLanguage(item.description, locale)}</bdi>
            </p>
            <ul>
              {item.uses.map((one) => {
                const used = page.materials.find((row) => row.id === one.materialId);
                const over = one.planned !== null && one.given > one.planned;
                return (
                  <li key={one.materialId} className="flex flex-wrap items-center gap-x-6 gap-y-1 py-1 text-sm">
                    <span className="min-w-0 flex-1 basis-40">
                      <bdi>{used ? materialName(used, locale) : ""}</bdi>{" "}
                      <bdi className="text-muted-foreground">({used?.unit})</bdi>
                    </span>
                    <span>
                      {copy.planned} <span className="font-semibold tabular-nums">{amount(one.planned, locale)}</span>
                      {one.linked ? <span className="text-muted-foreground"> {copy.planLinked}</span> : null}
                    </span>
                    <span className={over ? "text-warning font-medium" : undefined}>
                      {over ? "\u25B2 " : ""}
                      {copy.given} <span className="font-semibold tabular-nums">{amount(one.given, locale)}</span>
                    </span>
                    {one.broken > 0 ? (
                      <span>
                        {copy.broken} <span className="font-semibold tabular-nums">{amount(one.broken, locale)}</span>
                      </span>
                    ) : null}
                    {page.store.can.plan && !one.linked ? (
                      <Button
                        variant="ghost"
                        className={tall}
                        onClick={() =>
                          setForm({
                            workItemId: item.id,
                            materialId: one.materialId,
                            quantity: String(one.planned ?? one.suggested ?? ""),
                          })
                        }
                      >
                        {one.planned === null ? copy.planSet : copy.change}
                      </Button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  );
}
