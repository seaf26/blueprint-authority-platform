"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  amount,
  materialName,
  quantityFrom,
  type StockStocktake,
  type StoreMaterial,
  type StorePage,
} from "@/lib/company/stock";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";
import { put } from "@/lib/i18n/stock-copy";

import { box, Field, NoteLine, QuantityInput, tall, useStockSend } from "../stock-parts";
import { Actions, type FormProps, Line, MaterialSelect } from "./store-forms";

export const WASTE_PHOTO_TYPES = "image/jpeg,image/png,image/webp";
export const PHOTO_LIMIT = 10 * 1024 * 1024;

/** One material on one BOQ item, with how much of it is still at the work (spec 372). */
type AtWork = { key: string; workItemId: string; materialId: string; atWork: number; label: string };

function stillAtWork(page: StorePage, locale: DashboardLocale): AtWork[] {
  return page.work.flatMap((item) =>
    item.uses.flatMap((use) => {
      const material = page.materials.find((one) => one.id === use.materialId);
      return material && use.atWork > 0
        ? [
            {
              key: `${item.id}|${use.materialId}`,
              workItemId: item.id,
              materialId: use.materialId,
              atWork: use.atWork,
              label: `${materialName(material, locale)} · ${item.code} · ${oneLanguage(item.description, locale).slice(0, 70)}`,
            },
          ]
        : [];
    }),
  );
}

/** Good material that comes back from the work. Only what was given out and is still there can be chosen. */
export function ReturnForm({ locale, page, onDone, onCancel }: FormProps) {
  const { copy, busy, note, setNote, send } = useStockSend(locale);
  const [id] = useState(() => crypto.randomUUID());
  const [key, setKey] = useState("");
  const [typed, setTyped] = useState("");
  const choices = stillAtWork(page, locale);
  const chosen = choices.find((one) => one.key === key);
  const material = page.materials.find((one) => one.id === chosen?.materialId);
  const quantity = quantityFrom(typed);
  const tooMuch = chosen !== undefined && quantity !== null && quantity > chosen.atWork;

  async function submit() {
    if (!quantity || !chosen || !material) return setNote({ tone: "bad", text: copy.errors.VALIDATION_FAILED });
    // The line under the quantity already says it is too much.
    if (tooMuch) return;
    const body = { id, materialId: chosen.materialId, workItemId: chosen.workItemId, quantity, savedOnSiteAt: null };
    const path = `/stores/${page.store.id}/returns`;
    const sent = await send(path, "POST", body, () => ({
      kind: "stock-return",
      contractId: page.store.contractId,
      label: `${materialName(material, locale)} · ${amount(quantity, locale)} ${material.unit}`,
      steps: [{ url: `/api/company/stock${path}`, json: { ...body, savedOnSiteAt: new Date().toISOString() } }],
    }));
    if (sent.status === "saved") onDone(copy.saved);
    if (sent.status === "kept") onDone(copy.keptOnPhone);
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <p className="text-muted-foreground text-sm">{copy.giveBackHelp}</p>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label={copy.material}>
          <select className={box} required value={key} onChange={(e) => setKey(e.target.value)}>
            <option value="">{copy.choose}</option>
            {choices.map((one) => (
              <option key={one.key} value={one.key}>
                {one.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label={copy.quantity}>
          <QuantityInput value={typed} unit={material?.unit} onChange={setTyped} />
        </Field>
      </div>
      {chosen && material ? (
        <dl className="max-w-md text-sm">
          <Line label={copy.stillAtWork} value={`${amount(chosen.atWork, locale)} ${material.unit}`} />
        </dl>
      ) : null}
      {tooMuch ? <p className="text-warning text-sm font-medium">{`\u25B2 ${copy.errors.MORE_THAN_GIVEN}`}</p> : null}
      <NoteLine note={note} />
      <Actions copy={copy} busy={busy} label={copy.giveBack} onCancel={onCancel} />
    </form>
  );
}

/** Material that leaves for another store of the same company. The other Storekeeper counts it on arrival. */
export function SendForm({ locale, page, request, onDone, onCancel }: FormProps) {
  const { copy, busy, note, setNote, send } = useStockSend(locale);
  const [id] = useState(() => crypto.randomUUID());
  const only = page.destinations.length === 1 ? page.destinations[0].id : "";
  const [toStoreId, setToStoreId] = useState(request?.to.id ?? only);
  const [materialId, setMaterialId] = useState(request?.materialId ?? "");
  const [typed, setTyped] = useState(request ? String(request.quantity) : "");
  const [carrier, setCarrier] = useState("");
  const material = page.materials.find((one) => one.id === materialId);
  const quantity = quantityFrom(typed);
  const has = material?.quantity ?? 0;

  async function submit() {
    if (!quantity || !material) return setNote({ tone: "bad", text: copy.errors.VALIDATION_FAILED });
    const body = {
      id,
      toStoreId,
      materialId,
      quantity,
      carrier: carrier.trim() || null,
      savedOnSiteAt: null,
      ...(request ? { requestId: request.id } : {}),
    };
    const path = `/stores/${page.store.id}/moves`;
    const sent = await send(path, "POST", body, () => ({
      kind: "stock-send",
      contractId: page.store.contractId,
      label: `${materialName(material, locale)} · ${amount(quantity, locale)} ${material.unit}`,
      steps: [{ url: `/api/company/stock${path}`, json: { ...body, savedOnSiteAt: new Date().toISOString() } }],
    }));
    if (sent.status === "saved") onDone(copy.saved);
    if (sent.status === "kept") onDone(copy.keptOnPhone);
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <p className="text-muted-foreground text-sm">{copy.sendAwayHelp}</p>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label={copy.toStore}>
          <select
            className={box}
            required
            disabled={request !== undefined}
            value={toStoreId}
            onChange={(e) => setToStoreId(e.target.value)}
          >
            <option value="">{copy.choose}</option>
            {page.destinations.map((one) => (
              <option key={one.id} value={one.id}>
                {one.projectLabel ? `${one.name} · ${oneLanguage(one.projectLabel, locale)}` : one.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={copy.carrier}>
          <input
            className={box}
            dir="auto"
            maxLength={160}
            value={carrier}
            onChange={(e) => setCarrier(e.target.value)}
          />
        </Field>
        <MaterialSelect
          locale={locale}
          copy={copy}
          materials={request && material ? [material] : page.materials.filter((one) => one.active && one.held)}
          value={materialId}
          onChange={setMaterialId}
        />
        <Field label={copy.quantity}>
          <QuantityInput value={typed} unit={material?.unit} onChange={setTyped} />
        </Field>
      </div>
      {material && !page.balancesHidden ? (
        <dl className="max-w-md text-sm">
          <Line label={copy.inStore} value={`${amount(has, locale)} ${material.unit}`} />
          {quantity !== null ? (
            <Line label={copy.left} value={`${amount(has - quantity, locale)} ${material.unit}`} strong />
          ) : null}
        </dl>
      ) : null}
      {material && !page.balancesHidden && quantity !== null && quantity > has ? (
        <p className="text-warning text-sm font-medium">{`\u25B2 ${copy.notEnough}`}</p>
      ) : null}
      <NoteLine note={note} />
      <Actions copy={copy} busy={busy} label={copy.send} onCancel={onCancel} />
    </form>
  );
}

/** Broken or spoiled material, with a photo. In the store it comes off the balance once somebody else approves it. */
export function WasteForm({ locale, page, onDone, onCancel }: FormProps) {
  const { copy, busy, note, setNote, send } = useStockSend(locale);
  const [id] = useState(() => crypto.randomUUID());
  const choices = stillAtWork(page, locale);
  // Only a Storekeeper writes off what is in the store; anyone on the site may say what broke at the work.
  const places = [
    ...(page.store.can.keep ? (["store"] as const) : []),
    ...(choices.length > 0 ? (["work"] as const) : []),
  ];
  const [place, setPlace] = useState<"store" | "work">(places[0] ?? "store");
  const [materialId, setMaterialId] = useState("");
  const [key, setKey] = useState("");
  const [workArea, setWorkArea] = useState("");
  const [typed, setTyped] = useState("");
  const [reason, setReason] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const at = choices.find((one) => one.key === key);
  const material = page.materials.find((one) => one.id === (place === "store" ? materialId : at?.materialId));
  const quantity = quantityFrom(typed);

  async function submit() {
    if (!quantity || !material || !reason.trim()) {
      setNote({ tone: "bad", text: copy.errors.VALIDATION_FAILED });
      return;
    }
    if (photo && photo.size > PHOTO_LIMIT) return setNote({ tone: "bad", text: copy.wastePhotoHelp });
    const body = {
      id,
      place,
      materialId: material.id,
      workItemId: place === "work" ? (at?.workItemId ?? null) : null,
      workArea: place === "work" ? workArea.trim() || null : null,
      quantity,
      reason: reason.trim(),
      savedOnSiteAt: null,
    };
    const path = `/stores/${page.store.id}/waste`;
    const photoPath = `/waste/${id}/photo`;
    const sent = await send(path, "POST", body, () => ({
      kind: "stock-waste",
      contractId: page.store.contractId,
      label: `${materialName(material, locale)} · ${amount(quantity, locale)} ${material.unit}`,
      steps: [
        { url: `/api/company/stock${path}`, json: { ...body, savedOnSiteAt: new Date().toISOString() } },
        ...(photo
          ? [
              {
                url: `/api/company/stock${photoPath}`,
                form: [["file", { blob: photo, filename: photo.name }]] as [string, { blob: Blob; filename: string }][],
              },
            ]
          : []),
      ],
    }));
    if (sent.status === "kept") return onDone(copy.keptOnPhone);
    if (sent.status !== "saved") return;
    if (photo) {
      const form = new FormData();
      form.set("file", photo, photo.name);
      const added = await send(photoPath, "POST", form);
      if (added.status !== "saved") return onDone(copy.wastePhotoFailed);
    }
    onDone(copy.saved);
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-sm font-medium">{copy.wasteWhere}</legend>
        <div className="flex flex-wrap gap-x-6">
          {places.map((one) => (
            <label key={one} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
              <input
                type="radio"
                name="waste-place"
                value={one}
                className="accent-primary size-5"
                checked={place === one}
                onChange={() => setPlace(one)}
              />
              {copy.wastePlaces[one]}
            </label>
          ))}
        </div>
        <p className="text-muted-foreground text-sm">{copy.wastePlaceHelp[place]}</p>
      </fieldset>
      <div className="grid gap-3 md:grid-cols-2">
        {place === "store" ? (
          <MaterialSelect
            locale={locale}
            copy={copy}
            materials={page.materials.filter((one) => one.active && one.held)}
            value={materialId}
            onChange={setMaterialId}
          />
        ) : (
          <Field label={copy.material}>
            <select className={box} required value={key} onChange={(e) => setKey(e.target.value)}>
              <option value="">{copy.choose}</option>
              {choices.map((one) => (
                <option key={one.key} value={one.key}>
                  {one.label}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label={copy.quantity}>
          <QuantityInput value={typed} unit={material?.unit} onChange={setTyped} />
        </Field>
        <Field label={copy.wasteReason}>
          <input
            className={box}
            dir="auto"
            required
            maxLength={300}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </Field>
        {place === "work" ? (
          <Field label={copy.workArea}>
            <input
              className={box}
              dir="auto"
              maxLength={160}
              value={workArea}
              onChange={(e) => setWorkArea(e.target.value)}
            />
          </Field>
        ) : null}
      </div>
      {place === "work" && at && material ? (
        <dl className="max-w-md text-sm">
          <Line label={copy.stillAtWork} value={`${amount(at.atWork, locale)} ${material.unit}`} />
        </dl>
      ) : null}
      <Field label={copy.wastePhoto} help={copy.wastePhotoHelp}>
        <input
          className={`${box} file:bg-muted py-2 file:me-3 file:rounded-md file:border-0 file:px-3 file:py-1`}
          type="file"
          accept={WASTE_PHOTO_TYPES}
          onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
        />
      </Field>
      <NoteLine note={note} />
      <Actions copy={copy} busy={busy} label={copy.save} onCancel={onCancel} />
    </form>
  );
}

/** The blind count sheet: the page has no balance to show, because the server does not send one (spec 372). */
export function CountSheet({
  locale,
  page,
  count,
  onDone,
}: {
  locale: DashboardLocale;
  page: StorePage;
  count: StockStocktake;
  onDone: (text: string) => void;
}) {
  const { copy, busy, note, setNote, send } = useStockSend(locale);
  const [commandId] = useState(() => crypto.randomUUID());
  const [typed, setTyped] = useState<Record<string, string>>({});
  const active = page.materials.filter((one) => one.active);
  const expected = active.filter((one) => one.held);
  const others = active.filter((one) => !one.held);
  const blank = expected.filter((one) => !(typed[one.id] ?? "").trim()).length;

  async function submit() {
    const filled = active.filter((one) => (typed[one.id] ?? "").trim());
    if (filled.length === 0) return setNote({ tone: "bad", text: copy.countNone });
    const lines = filled.map((one) => ({ materialId: one.id, quantity: quantityFrom(typed[one.id]) }));
    const bad = lines.findIndex((line) => line.quantity === null);
    if (bad >= 0) {
      const name = materialName(filled[bad], locale);
      setNote({ tone: "bad", text: `${name}: ${copy.errors.VALIDATION_FAILED}` });
      return;
    }
    const path = `/records/stocktakes/${count.id}/submit`;
    const body = { commandId, recordVersion: count.recordVersion, lines, savedOnSiteAt: null };
    const sent = await send(path, "POST", body, () => ({
      kind: "stock-count",
      contractId: page.store.contractId,
      label: `${page.store.name} · ${put(copy.countName, { number: amount(count.number, locale) })}`,
      steps: [{ url: `/api/company/stock${path}`, json: { ...body, savedOnSiteAt: new Date().toISOString() } }],
    }));
    if (sent.status === "saved") onDone(copy.saved);
    if (sent.status === "kept") onDone(copy.keptOnPhone);
  }

  async function stop() {
    const sent = await send(`/records/stocktakes/${count.id}/cancel`, "POST", { recordVersion: count.recordVersion });
    if (sent.status === "saved") onDone(copy.saved);
  }

  const row = (one: StoreMaterial) => (
    <li key={one.id} className="py-2 not-last:border-b">
      <label className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span className="min-w-0 flex-1 basis-28 text-sm font-medium">
          <bdi>{materialName(one, locale)}</bdi>
        </span>
        <span className="flex w-44 items-center gap-2">
          <input
            className={`${box} tabular-nums`}
            name={`count-${one.id}`}
            dir="ltr"
            inputMode="decimal"
            autoComplete="off"
            value={typed[one.id] ?? ""}
            onChange={(e) => setTyped((was) => ({ ...was, [one.id]: e.target.value }))}
          />
          <bdi className="text-muted-foreground w-14 shrink-0 text-sm">{one.unit}</bdi>
        </span>
      </label>
    </li>
  );

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <p className="text-muted-foreground text-sm">{copy.countSheetHelp}</p>
      <ul className="max-w-2xl">{(expected.length > 0 ? expected : active).map(row)}</ul>
      {expected.length > 0 && others.length > 0 ? (
        <details className="max-w-2xl">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium underline underline-offset-4">
            {copy.countOthers}
          </summary>
          <ul>{others.map(row)}</ul>
        </details>
      ) : null}
      {blank > 0 && blank < expected.length ? (
        <p className="text-sm">{put(copy.countBlank, { count: amount(blank, locale) })}</p>
      ) : null}
      <NoteLine note={note} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className={tall} disabled={busy}>
          {busy ? copy.saving : copy.sendCount}
        </Button>
        <Button type="button" variant="outline" className={tall} disabled={busy} onClick={() => void stop()}>
          {copy.stopCount}
        </Button>
      </div>
    </form>
  );
}
