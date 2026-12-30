"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  amount,
  materialName,
  overPlan,
  quantityFrom,
  type StockMoveRequest,
  type StockWork,
  type StoreMaterial,
  type StorePage,
} from "@/lib/company/stock";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";
import { put, type StockCopy } from "@/lib/i18n/stock-copy";

import { box, Check, Field, MaterialForm, NoteLine, QuantityInput, tall, useStockSend } from "../stock-parts";

export type StockForm = "receive" | "give" | "ask" | "count" | "return" | "send" | "waste";
export type FormProps = {
  locale: DashboardLocale;
  page: StorePage;
  materialId?: string;
  /** The request of another store that this move answers. */
  request?: StockMoveRequest;
  /** Called once the entry is saved or kept on the phone, with the words to show. */
  onDone: (text: string) => void;
  onCancel: () => void;
};

export const PHOTO_TYPES = "image/jpeg,image/png,image/webp,application/pdf";

export function Actions({
  copy,
  busy,
  label,
  onCancel,
}: {
  copy: StockCopy;
  busy: boolean;
  label: string;
  onCancel: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button type="submit" className={tall} disabled={busy}>
        {busy ? copy.saving : label}
      </Button>
      <Button type="button" variant="outline" className={tall} disabled={busy} onClick={onCancel}>
        {copy.cancel}
      </Button>
    </div>
  );
}

export function MaterialSelect({
  locale,
  copy,
  materials,
  value,
  onChange,
}: {
  locale: DashboardLocale;
  copy: StockCopy;
  materials: StoreMaterial[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <Field label={copy.material}>
      <select className={box} required value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{copy.choose}</option>
        {materials.map((material) => (
          <option key={material.id} value={material.id}>
            {`${materialName(material, locale)} (${material.unit})`}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function WorkFields({
  locale,
  copy,
  work,
  workItemId,
  workArea,
  onItem,
  onArea,
}: {
  locale: DashboardLocale;
  copy: StockCopy;
  work: StockWork[];
  workItemId: string;
  workArea: string;
  onItem: (id: string) => void;
  onArea: (area: string) => void;
}) {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <Field label={copy.boqItem}>
        <select className={box} required value={workItemId} onChange={(e) => onItem(e.target.value)}>
          <option value="">{copy.choose}</option>
          {work.map((item) => (
            <option key={item.id} value={item.id}>
              {`${item.code} · ${oneLanguage(item.description, locale).slice(0, 90)}`}
            </option>
          ))}
        </select>
      </Field>
      <Field label={copy.workArea}>
        <input className={box} dir="auto" maxLength={160} value={workArea} onChange={(e) => onArea(e.target.value)} />
      </Field>
    </div>
  );
}

/** Planned against given for the chosen BOQ item, and the reason box once it goes over. */
export function PlanCheck({
  locale,
  copy,
  work,
  workItemId,
  materialId,
  quantity,
  reason,
  onReason,
}: {
  locale: DashboardLocale;
  copy: StockCopy;
  work: StockWork[];
  workItemId: string;
  materialId: string;
  quantity: number;
  reason: string;
  onReason: (reason: string) => void;
}) {
  const use = work.find((item) => item.id === workItemId)?.uses.find((one) => one.materialId === materialId);
  if (!use || use.planned === null) return null;
  const over = overPlan(work, workItemId, materialId, quantity);
  return (
    <div className={over ? "bg-warning-bg flex flex-col gap-3 rounded-md p-3" : ""}>
      <p className="text-sm">
        {put(copy.planLine, { planned: amount(use.planned, locale), given: amount(use.given, locale) })}
      </p>
      {over ? (
        <>
          <p className="text-warning text-sm font-medium">{`\u25B2 ${copy.overPlan}`}</p>
          <Field label={copy.reason}>
            <input
              className={box}
              dir="auto"
              required
              maxLength={300}
              value={reason}
              onChange={(e) => onReason(e.target.value)}
            />
          </Field>
        </>
      ) : null}
    </div>
  );
}

export function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 py-1.5 ${strong ? "border-t font-semibold" : ""}`}>
      <dt>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}

export function CountForm({ locale, page, materialId = "", onDone, onCancel }: FormProps) {
  const { copy, busy, note, setNote, send } = useStockSend(locale);
  const [id] = useState(() => crypto.randomUUID());
  const [material, setMaterial] = useState(materialId);
  const [counted, setCounted] = useState("");
  const chosen = page.materials.find((one) => one.id === material);

  async function submit() {
    const quantity = quantityFrom(counted);
    if (quantity === null) return setNote({ tone: "bad", text: copy.errors.VALIDATION_FAILED });
    const sent = await send(`/stores/${page.store.id}/counts`, "POST", { id, materialId: material, quantity });
    if (sent.status === "saved") onDone(copy.saved);
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <p className="text-muted-foreground text-sm">{copy.countHelp}</p>
      <div className="grid gap-3 md:grid-cols-2">
        <MaterialSelect
          locale={locale}
          copy={copy}
          materials={page.materials.filter((one) => one.active && one.canCount)}
          value={material}
          onChange={setMaterial}
        />
        <Field label={copy.counted}>
          <QuantityInput value={counted} unit={chosen?.unit} onChange={setCounted} />
        </Field>
      </div>
      <NoteLine note={note} />
      <Actions copy={copy} busy={busy} label={copy.save} onCancel={onCancel} />
    </form>
  );
}

export function IssueForm({ locale, page, mode, onDone, onCancel }: FormProps & { mode: "ask" | "give" }) {
  const { copy, busy, note, setNote, send } = useStockSend(locale);
  const [id] = useState(() => crypto.randomUUID());
  const [material, setMaterial] = useState("");
  const [workItemId, setWorkItemId] = useState("");
  const [workArea, setWorkArea] = useState("");
  const [typed, setTyped] = useState("");
  const [reason, setReason] = useState("");
  const chosen = page.materials.find((one) => one.id === material);
  const quantity = quantityFrom(typed);
  const has = chosen?.quantity ?? 0;

  async function submit() {
    if (quantity === null || quantity === 0 || !chosen) {
      setNote({ tone: "bad", text: copy.errors.VALIDATION_FAILED });
      return;
    }
    const body = {
      id,
      mode,
      materialId: material,
      workItemId,
      workArea: workArea.trim() || null,
      quantity,
      reason: overPlan(page.work, workItemId, material, quantity) ? reason.trim() || null : null,
      savedOnSiteAt: null,
    };
    const path = `/stores/${page.store.id}/issues`;
    const sent = await send(path, "POST", body, () => ({
      kind: mode === "ask" ? "stock-ask" : "stock-give",
      contractId: page.store.contractId,
      label: `${materialName(chosen, locale)} · ${amount(quantity, locale)} ${chosen.unit}`,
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
      <div className="grid gap-3 md:grid-cols-2">
        <MaterialSelect
          locale={locale}
          copy={copy}
          materials={page.materials.filter((one) => one.active)}
          value={material}
          onChange={setMaterial}
        />
        <Field label={copy.quantity}>
          <QuantityInput value={typed} unit={chosen?.unit} onChange={setTyped} />
        </Field>
      </div>
      <WorkFields
        locale={locale}
        copy={copy}
        work={page.work}
        workItemId={workItemId}
        workArea={workArea}
        onItem={setWorkItemId}
        onArea={setWorkArea}
      />
      {chosen && !page.balancesHidden ? (
        <dl className="max-w-md text-sm">
          <Line label={copy.inStore} value={`${amount(has, locale)} ${chosen.unit}`} />
          {mode === "give" && quantity !== null ? (
            <Line label={copy.left} value={`${amount(has - quantity, locale)} ${chosen.unit}`} strong />
          ) : null}
        </dl>
      ) : null}
      {mode === "give" && !page.balancesHidden && chosen && quantity !== null && quantity > has ? (
        <p className="text-warning text-sm font-medium">{`\u25B2 ${copy.notEnough}`}</p>
      ) : null}
      <PlanCheck
        locale={locale}
        copy={copy}
        work={page.work}
        workItemId={workItemId}
        materialId={material}
        quantity={quantity ?? 0}
        reason={reason}
        onReason={setReason}
      />
      <NoteLine note={note} />
      <Actions copy={copy} busy={busy} label={mode === "ask" ? copy.sendRequest : copy.handOver} onCancel={onCancel} />
    </form>
  );
}

export function DeliveryForm({ locale, page, onDone, onCancel }: FormProps) {
  const { copy, busy, note, setNote, send } = useStockSend(locale);
  const [ids] = useState(() => ({ receipt: crypto.randomUUID(), issue: crypto.randomUUID() }));
  const [adding, setAdding] = useState(false);
  const [material, setMaterial] = useState("");
  const [noteNumber, setNoteNumber] = useState("");
  const [supplier, setSupplier] = useState("");
  const [onNote, setOnNote] = useState("");
  const [counted, setCounted] = useState("");
  const [refused, setRefused] = useState("");
  const [refusedReason, setRefusedReason] = useState("");
  const [inspect, setInspect] = useState(false);
  const [direct, setDirect] = useState(false);
  const [workItemId, setWorkItemId] = useState("");
  const [workArea, setWorkArea] = useState("");
  const [reason, setReason] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [useBy, setUseBy] = useState("");
  const chosen = page.materials.find((one) => one.id === material);
  const site = page.store.contractId !== null;
  const noteQuantity = quantityFrom(onNote);
  const countedQuantity = quantityFrom(counted);
  const refusedQuantity = refused.trim() === "" ? 0 : quantityFrom(refused);
  const good =
    countedQuantity !== null && refusedQuantity !== null
      ? Math.round((countedQuantity - refusedQuantity) * 1000) / 1000
      : null;
  const difference =
    noteQuantity !== null && countedQuantity !== null
      ? Math.round((countedQuantity - noteQuantity) * 1000) / 1000
      : null;
  const withUnit = (value: number) => `${amount(value, locale)} ${chosen?.unit ?? ""}`.trim();

  async function submit() {
    if (!chosen || !noteQuantity || countedQuantity === null || refusedQuantity === null || good === null || good < 0) {
      setNote({ tone: "bad", text: copy.errors.VALIDATION_FAILED });
      return;
    }
    if (photo && photo.size > 10 * 1024 * 1024) {
      setNote({ tone: "bad", text: copy.photoHelp });
      return;
    }
    const body = {
      id: ids.receipt,
      materialId: material,
      noteNumber: noteNumber.trim() || null,
      supplier: supplier.trim() || null,
      noteQuantity,
      countedQuantity,
      refusedQuantity,
      refusedReason: refusedQuantity > 0 ? refusedReason.trim() || null : null,
      needsInspection: inspect,
      direct: direct
        ? {
            issueId: ids.issue,
            workItemId,
            workArea: workArea.trim() || null,
            reason: overPlan(page.work, workItemId, material, good) ? reason.trim() || null : null,
          }
        : null,
      savedOnSiteAt: null,
      ...(useBy && !direct ? { useBy } : {}),
    };
    const path = `/stores/${page.store.id}/receipts`;
    const photoPath = `/receipts/${ids.receipt}/photo`;
    const sent = await send(path, "POST", body, () => ({
      kind: "stock-receive",
      contractId: page.store.contractId,
      label: `${materialName(chosen, locale)} · ${withUnit(countedQuantity)}`,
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
      if (added.status !== "saved") return onDone(copy.photoFailed);
    }
    onDone(copy.saved);
  }

  if (adding) {
    return (
      <MaterialForm
        locale={locale}
        material={null}
        onDone={(id) => {
          if (id) setMaterial(id);
          setAdding(false);
        }}
      />
    );
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="grid items-start gap-3 md:grid-cols-3">
        <div className="flex flex-col items-start gap-1 *:w-full">
          <MaterialSelect
            locale={locale}
            copy={copy}
            materials={page.materials.filter((one) => one.active)}
            value={material}
            onChange={setMaterial}
          />
          <Button type="button" variant="link" className="min-h-11 justify-start px-0" onClick={() => setAdding(true)}>
            {copy.addMaterial}
          </Button>
        </div>
        <Field label={copy.noteNumber}>
          <input
            className={box}
            dir="auto"
            maxLength={60}
            value={noteNumber}
            onChange={(e) => setNoteNumber(e.target.value)}
          />
        </Field>
        <Field label={copy.supplier}>
          <input
            className={box}
            dir="auto"
            maxLength={160}
            value={supplier}
            onChange={(e) => setSupplier(e.target.value)}
          />
        </Field>
        <Field label={copy.noteQuantity}>
          <QuantityInput value={onNote} unit={chosen?.unit} onChange={setOnNote} />
        </Field>
        <Field label={copy.countedQuantity}>
          <QuantityInput value={counted} unit={chosen?.unit} onChange={setCounted} />
        </Field>
        <Field label={copy.refusedQuantity}>
          <QuantityInput value={refused} unit={chosen?.unit} required={false} onChange={setRefused} />
        </Field>
        {direct ? null : (
          <Field label={copy.useByOptional} help={copy.useByOptionalHelp}>
            <input className={box} type="date" value={useBy} onChange={(e) => setUseBy(e.target.value)} />
          </Field>
        )}
      </div>
      {refusedQuantity !== null && refusedQuantity > 0 ? (
        <Field label={copy.refusedReason}>
          <input
            className={box}
            dir="auto"
            required
            maxLength={300}
            value={refusedReason}
            onChange={(e) => setRefusedReason(e.target.value)}
          />
        </Field>
      ) : null}
      <Field label={copy.photo} help={copy.photoHelp}>
        <input
          className={`${box} file:bg-muted py-2 file:me-3 file:rounded-md file:border-0 file:px-3 file:py-1`}
          type="file"
          accept={PHOTO_TYPES}
          onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
        />
      </Field>
      {site ? (
        <div className="grid gap-x-3 md:grid-cols-2">
          <Check
            label={copy.needsInspection}
            help={copy.needsInspectionHelp}
            checked={inspect}
            disabled={direct}
            onChange={setInspect}
          />
          <Check label={copy.direct} help={copy.directHelp} checked={direct} disabled={inspect} onChange={setDirect} />
        </div>
      ) : null}
      {direct ? (
        <>
          <WorkFields
            locale={locale}
            copy={copy}
            work={page.work}
            workItemId={workItemId}
            workArea={workArea}
            onItem={setWorkItemId}
            onArea={setWorkArea}
          />
          <PlanCheck
            locale={locale}
            copy={copy}
            work={page.work}
            workItemId={workItemId}
            materialId={material}
            quantity={Math.max(good ?? 0, 0)}
            reason={reason}
            onReason={setReason}
          />
        </>
      ) : null}
      {chosen && good !== null && good >= 0 ? (
        <div className="max-w-md text-sm">
          <dl>
            <Line label={inspect ? copy.held : direct ? copy.toWork : copy.intoStore} value={withUnit(good)} strong />
          </dl>
          {difference ? (
            <p className="text-warning font-medium">
              {`\u25B2 ${put(difference < 0 ? copy.shorter : copy.longer, { quantity: withUnit(Math.abs(difference)) })}`}
            </p>
          ) : null}
        </div>
      ) : null}
      <NoteLine note={note} />
      <Actions copy={copy} busy={busy} label={copy.save} onCancel={onCancel} />
    </form>
  );
}
