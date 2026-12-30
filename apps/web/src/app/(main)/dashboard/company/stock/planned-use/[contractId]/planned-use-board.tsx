"use client";

import { useState } from "react";

import { PageSection } from "@/components/app/page-frame";
import { Button } from "@/components/ui/button";
import {
  amount,
  materialName,
  type PlannedItem,
  type PlannedMaterial,
  type PlannedPage,
  type PlannedUse,
} from "@/lib/company/stock";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";
import { put, stockCopy } from "@/lib/i18n/stock-copy";
import { stockPlanCopy } from "@/lib/i18n/stock-plan-copy";

import { when } from "../../[storeId]/store-records";
import { UseQuestionRow } from "../../[storeId]/store-use-questions";
import { Rows } from "../../[storeId]/store-workspace";
import { box, Field, NoteLine, tall, useStockSend } from "../../stock-parts";
import { LinkForm } from "./link-form";

type Props = { locale: DashboardLocale; page: PlannedPage };

/** A quantity beside its unit. */
const withUnit = (value: number | null, unit: string | null | undefined, locale: DashboardLocale) =>
  `${amount(value, locale)} ${unit ?? ""}`.trim();

/** What was used above the plan carries its sign, so more and less never look the same. */
const difference = (value: number, locale: DashboardLocale) =>
  value > 0 ? `+${amount(value, locale)}` : amount(value, locale);

export function PlannedUseBoard({ locale, page }: Props) {
  const copy = stockPlanCopy[locale];
  const [find, setFind] = useState("");
  const words = find.trim().toLocaleLowerCase(locale);
  const found = page.items.filter((item) =>
    `${item.code} ${item.description}`.toLocaleLowerCase(locale).includes(words),
  );
  const linked = found.filter((item) => item.link);
  const others = found.filter((item) => !item.link);
  const row = (item: PlannedItem) => (
    <ItemRow key={`${item.id}-${item.link?.recordVersion ?? 0}`} locale={locale} page={page} item={item} />
  );
  return (
    <>
      <div className="max-w-md">
        <Field label={copy.search}>
          <input
            className={box}
            type="search"
            placeholder={copy.searchHint}
            value={find}
            onChange={(event) => setFind(event.target.value)}
          />
        </Field>
      </div>
      <PageSection title={copy.linkedTitle}>
        {page.can.read ? <p className="text-muted-foreground mb-4 text-sm">{copy.notFinished}</p> : null}
        {linked.length === 0 && !words && !page.can.link ? (
          <p className="text-muted-foreground mb-4 text-sm">{copy.linkedEmptyReader}</p>
        ) : null}
        <Rows rows={linked} locale={locale} empty={words ? copy.noMatch : copy.linkedEmpty} render={row} />
      </PageSection>
      <PageSection title={copy.unlinkedTitle}>
        <Rows rows={others} locale={locale} empty={words ? copy.noMatch : copy.unlinkedEmpty} render={row} />
      </PageSection>
    </>
  );
}

function ItemRow({ locale, page, item }: Props & { item: PlannedItem }) {
  const copy = stockPlanCopy[locale];
  const [linking, setLinking] = useState(false);
  const material = (id: string | null) => page.materials.find((one) => one.id === id);
  const questions = page.questions.filter((one) => one.itemCode === item.code);
  return (
    <li className="flex flex-col gap-4 py-5 not-last:border-b">
      <p className="font-medium">
        <bdi>{item.code}</bdi> · <bdi>{oneLanguage(item.description, locale)}</bdi>
      </p>
      {page.can.read && (item.link || item.built !== null || item.accepted > 0) ? (
        <dl className="grid max-w-md grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-sm">
          <dt>{copy.built}</dt>
          <dd className="text-end font-semibold tabular-nums">
            {item.built === null ? copy.notBuilt : withUnit(item.built, item.unit, locale)}
          </dd>
          <dt>{copy.accepted}</dt>
          <dd className="text-end tabular-nums">{withUnit(item.accepted, item.unit, locale)}</dd>
          <dt>{copy.inBoq}</dt>
          <dd className="text-end tabular-nums">{withUnit(item.quantity, item.unit, locale)}</dd>
        </dl>
      ) : null}
      {page.can.read && item.link && item.built === null ? (
        <p className="text-muted-foreground text-sm">{copy.notBuiltHelp}</p>
      ) : null}
      {page.can.read && item.otherUnitLines > 0 ? (
        <p className="text-warning text-sm font-medium">
          {`\u25B2 ${put(copy.otherUnit, { count: amount(item.otherUnitLines, locale) })}`}
        </p>
      ) : null}
      {item.uses.length > 0 ? (
        <>
          <UseTable locale={locale} item={item} material={material} />
          {item.uses
            .filter((use) => (use.difference ?? 0) > 0)
            .map((use) => (
              <Extra
                key={use.materialId}
                locale={locale}
                page={page}
                item={item}
                use={use}
                material={material(use.materialId)}
              />
            ))}
        </>
      ) : null}
      {questions.length > 0 ? (
        <ul>
          {questions.map((row) => (
            <UseQuestionRow
              key={`${row.id}-${row.recordVersion}`}
              locale={locale}
              materials={page.materials}
              row={row}
            />
          ))}
        </ul>
      ) : null}
      {item.link ? <LinkFacts locale={locale} item={item} material={material} /> : null}
      {page.can.link ? (
        linking ? (
          <LinkForm locale={locale} page={page} item={item} onClose={() => setLinking(false)} />
        ) : (
          <div>
            <Button variant="outline" className={tall} onClick={() => setLinking(true)}>
              {item.link ? copy.linkAgain : copy.link}
              <span className="sr-only"> {item.code}</span>
            </Button>
          </div>
        )
      ) : null}
    </li>
  );
}

type Named = { material: (id: string | null) => PlannedMaterial | undefined };

/** One row for each material; on a phone each row becomes a short list of its figures. */
function UseTable({ locale, item, material }: { locale: DashboardLocale; item: PlannedItem } & Named) {
  const copy = stockPlanCopy[locale];
  const cell =
    "tabular-nums max-sm:flex max-sm:justify-between max-sm:gap-4 max-sm:py-0.5 sm:py-2 sm:ps-4 sm:text-end max-sm:before:content-[attr(data-label)] max-sm:before:font-normal";
  return (
    <table className="w-full max-w-3xl text-sm max-sm:block">
      <thead className="max-sm:hidden">
        <tr className="border-b">
          <th scope="col" className="py-2 text-start font-medium">
            {copy.material}
          </th>
          {[copy.plannedSoFar, copy.used, copy.difference].map((label) => (
            <th key={label} scope="col" className="py-2 ps-4 text-end font-medium">
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="max-sm:block">
        {item.uses.map((use) => {
          const one = material(use.materialId);
          const over = (use.difference ?? 0) > 0;
          return (
            <tr key={use.materialId} className="not-last:border-b max-sm:block max-sm:py-2">
              <th scope="row" className="text-start font-medium max-sm:block sm:py-2">
                <bdi>{one ? materialName(one, locale) : ""}</bdi>{" "}
                <bdi className="text-muted-foreground font-normal">({one?.unit})</bdi>
                {over ? <span className="text-warning block font-medium">{`\u25B2 ${copy.overPlan}`}</span> : null}
                {item.link && !use.inLink ? (
                  <span className="text-muted-foreground block font-normal">{copy.notInLink}</span>
                ) : null}
              </th>
              <td className={cell} data-label={copy.plannedSoFar}>
                {use.planned === null ? "\u2013" : amount(use.planned, locale)}
              </td>
              <td className={cell} data-label={copy.used}>
                {amount(use.used, locale)}
              </td>
              <td className={`${cell} ${over ? "text-warning font-semibold" : ""}`} data-label={copy.difference}>
                {use.difference === null ? "\u2013" : <bdi dir="ltr">{difference(use.difference, locale)}</bdi>}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Used above the plan: how much of it is recorded waste, what is still open, and the question about the rest. */
function Extra({
  locale,
  page,
  item,
  use,
  material,
}: Props & { item: PlannedItem; use: PlannedUse; material: PlannedMaterial | undefined }) {
  const copy = stockPlanCopy[locale];
  const { busy, note, send } = useStockSend(locale);
  const [id] = useState(() => crypto.randomUUID());
  const open = use.notExplained ?? 0;
  const asked = page.questions.some(
    (one) => one.state === "asked" && one.itemCode === item.code && one.materialId === use.materialId,
  );
  return (
    <div className="bg-muted/40 flex max-w-3xl flex-col gap-3 rounded-md p-4 text-sm">
      <p className="font-medium">
        {put(copy.whereExtra, { material: material ? materialName(material, locale) : "" })}
      </p>
      <dl className="grid max-w-md grid-cols-[1fr_auto] gap-x-4 gap-y-1.5">
        <dt>{copy.broken}</dt>
        <dd className="text-end tabular-nums">{withUnit(use.broken, material?.unit, locale)}</dd>
        <dt>{copy.notExplained}</dt>
        <dd className="text-end font-semibold tabular-nums">{withUnit(open, material?.unit, locale)}</dd>
      </dl>
      {open === 0 ? <p className="text-muted-foreground">{copy.allExplained}</p> : null}
      {open > 0 && page.can.ask && page.storeId ? (
        asked ? (
          <p className="text-muted-foreground">{copy.asked}</p>
        ) : (
          <div>
            <Button
              className={tall}
              disabled={busy}
              onClick={() =>
                void send(`/stores/${page.storeId}/use-questions`, "POST", {
                  id,
                  workItemId: item.id,
                  materialId: use.materialId,
                })
              }
            >
              {busy ? stockCopy[locale].saving : copy.ask}
            </Button>
          </div>
        )
      ) : null}
      <NoteLine note={note} />
    </div>
  );
}

/** The figures kept with the contract, and who put them there. */
function LinkFacts({ locale, item, material }: { locale: DashboardLocale; item: PlannedItem } & Named) {
  const copy = stockPlanCopy[locale];
  const { link } = item;
  if (!link) return null;
  return (
    <div className="text-muted-foreground space-y-0.5 text-sm">
      <p>{put(copy.linkedTo, { code: link.rateCode, name: oneLanguage(link.rateName, locale) })}</p>
      {link.materials.map((part, index) => {
        const one = material(part.materialId);
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: the library may name one material twice; the order is kept.
          <p key={index}>
            {one
              ? put(copy.perUnit, {
                  unit: item.unit ?? "",
                  quantity: withUnit(part.perUnit, one.unit, locale),
                  material: materialName(one, locale),
                  waste: amount(part.wastePct, locale),
                })
              : put(copy.notKept, { name: part.name })}
          </p>
        );
      })}
      <p>{put(copy.linkedBy, { name: link.by ?? "", when: when(link.at, locale) })}</p>
    </div>
  );
}
