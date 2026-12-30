"use client";

import { useState } from "react";

import Link from "next/link";

import { Button } from "@/components/ui/button";
import {
  amount,
  type LibraryItem,
  linkSuggestion,
  materialName,
  type PlannedItem,
  type PlannedPage,
  quantityFrom,
} from "@/lib/company/stock";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";
import { put } from "@/lib/i18n/stock-copy";
import { stockPlanCopy } from "@/lib/i18n/stock-plan-copy";

import { box, Field, NoteLine, QuantityInput, tall, useStockSend } from "../../stock-parts";

type Choice = { materialId: string; holds: string };
const NOT_KEPT = "";

/** One BOQ item, one library item with the same unit, and which store material each of its materials is. */
export function LinkForm({
  locale,
  page,
  item,
  onClose,
}: {
  locale: DashboardLocale;
  page: PlannedPage;
  item: PlannedItem;
  onClose: () => void;
}) {
  const copy = stockPlanCopy[locale];
  const { copy: shared, busy, note, setNote, send } = useStockSend(locale);
  const offered = page.library.filter((one) => one.unitKey !== null && one.unitKey === item.unitKey);
  const choicesFor = (one: LibraryItem | undefined): Choice[] =>
    (one?.materials ?? []).map((need) => ({ materialId: linkSuggestion(need, page.materials) ?? NOT_KEPT, holds: "" }));
  const known = offered.find((one) => one.code.toLowerCase() === (item.link?.rateCode ?? item.code).toLowerCase());
  const [rateId, setRateId] = useState(known?.id ?? "");
  const [choices, setChoices] = useState<Choice[]>(() => choicesFor(known));
  const rate = offered.find((one) => one.id === rateId);
  const material = (id: string) => page.materials.find((one) => one.id === id);

  async function submit() {
    if (!rate) return;
    if (choices.every((choice) => choice.materialId === NOT_KEPT))
      return setNote({ tone: "bad", text: copy.chooseOne });
    const materials = choices.map((choice, index) => {
      const differs =
        choice.materialId !== NOT_KEPT && material(choice.materialId)?.unitKey !== rate.materials[index].unitKey;
      return { materialId: choice.materialId || null, holds: differs ? quantityFrom(choice.holds) : null, differs };
    });
    if (materials.some((one) => one.differs && !one.holds))
      return setNote({ tone: "bad", text: shared.errors.UNIT_DIFFERS });
    const sent = await send(`/planned-use/${page.contract.id}/links`, "PUT", {
      workItemId: item.id,
      rateItemId: rate.id,
      rateItemVersion: rate.recordVersion,
      materials: materials.map(({ materialId, holds }) => ({ materialId, holds })),
      recordVersion: item.link?.recordVersion ?? 0,
    });
    if (sent.status === "saved") onClose();
  }

  if (offered.length === 0) {
    return (
      <div className="bg-muted/40 flex max-w-3xl flex-col gap-3 rounded-md p-4 text-sm">
        <p>{put(copy.libraryEmpty, { unit: item.unit ?? "" })}</p>
        <div className="flex flex-wrap gap-2">
          <Button asChild className={tall}>
            <Link href="/dashboard/company/rates">{copy.openLibrary}</Link>
          </Button>
          <Button type="button" variant="outline" className={tall} onClick={onClose}>
            {shared.cancel}
          </Button>
        </div>
      </div>
    );
  }
  return (
    <form
      className="bg-muted/40 flex max-w-3xl flex-col gap-4 rounded-md p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      {item.link ? <p className="text-sm">{copy.linkAgainHelp}</p> : null}
      <Field label={copy.libraryItem} help={put(copy.libraryHelp, { unit: item.unit ?? "" })}>
        <select
          className={box}
          required
          value={rateId}
          onChange={(event) => {
            setRateId(event.target.value);
            setChoices(choicesFor(offered.find((one) => one.id === event.target.value)));
          }}
        >
          <option value="">{shared.choose}</option>
          {offered.map((one) => (
            <option key={one.id} value={one.id}>
              {`${one.code} · ${oneLanguage(one.name, locale).slice(0, 90)}`}
            </option>
          ))}
        </select>
      </Field>
      {rate?.materials.map((need, index) => {
        const choice = choices[index];
        const chosen = material(choice.materialId);
        const change = (next: Partial<Choice>) =>
          setChoices((all) => all.map((one, at) => (at === index ? { ...one, ...next } : one)));
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: the library may name one material twice; the order is fixed.
          <div key={`${rate.id}-${index}`} className="grid gap-3 border-t pt-4 md:grid-cols-2">
            <Field
              label={put(copy.storeMaterial, { name: need.name })}
              help={put(copy.needs, {
                quantity: amount(need.quantity, locale),
                unit: need.unit,
                boqUnit: item.unit ?? "",
                waste: amount(need.wastePct, locale),
              })}
            >
              <select
                className={box}
                value={choice.materialId}
                onChange={(event) => change({ materialId: event.target.value })}
              >
                <option value={NOT_KEPT}>{copy.notKeptChoice}</option>
                {page.materials
                  .filter((one) => one.active)
                  .map((one) => (
                    <option key={one.id} value={one.id}>
                      {`${materialName(one, locale)} (${one.unit})`}
                    </option>
                  ))}
              </select>
            </Field>
            {chosen && chosen.unitKey !== need.unitKey ? (
              <Field label={put(copy.holds, { libraryUnit: need.unit, storeUnit: chosen.unit })} help={copy.holdsHelp}>
                <QuantityInput value={choice.holds} unit={need.unit} onChange={(holds) => change({ holds })} />
              </Field>
            ) : null}
          </div>
        );
      })}
      <NoteLine note={note} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className={tall} disabled={busy || !rate}>
          {busy ? shared.saving : copy.saveLink}
        </Button>
        <Button type="button" variant="outline" className={tall} disabled={busy} onClick={onClose}>
          {shared.cancel}
        </Button>
      </div>
    </form>
  );
}
