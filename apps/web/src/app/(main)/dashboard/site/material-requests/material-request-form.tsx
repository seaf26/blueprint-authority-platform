"use client";

import { type FormEvent, useId, useState } from "react";

import { Plus, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";
import { checkNeed, materialKey, quantityInput } from "@/lib/purchasing/material-need.mjs";
import {
  type MaterialRequest,
  materialRequestsCopy,
  quantityText,
  requestLabel,
  type WorkItem,
} from "@/lib/purchasing/material-requests";

export type MaterialRequestContent = {
  workItemId: string;
  neededBy: string;
  place: string;
  note: string | null;
  overNeedReason: string | null;
  lines: { material: string; detail: string | null; unit: string; quantity: string }[];
};

type Row = { key: string; material: string; detail: string; unit: string; quantity: string };

const emptyRow = (): Row => ({ key: crypto.randomUUID(), material: "", detail: "", unit: "", quantity: "" });

function startRows(request?: MaterialRequest): Row[] {
  if (!request) return [emptyRow()];
  return request.lines.map((line) => ({
    key: crypto.randomUUID(),
    material: line.material,
    detail: line.detail ?? "",
    unit: line.unit,
    quantity: String(Number(line.quantity)),
  }));
}

/**
 * The material request form (spec 364). It works the need out as the person types, so a request above the need asks
 * for its reason before sending. The API makes the same sum again and decides. No price appears here.
 */
export function MaterialRequestForm({
  locale,
  workItems,
  today,
  managerAsks,
  request,
  busy,
  error,
  onSend,
  onClose,
}: {
  locale: DashboardLocale;
  workItems: readonly WorkItem[];
  today: string;
  /** The writer is a Site Manager, so the request goes straight to the Director. */
  managerAsks: boolean;
  /** The sent-back request being changed; a new request without it. */
  request?: MaterialRequest;
  busy: boolean;
  error: string | null;
  onSend: (content: MaterialRequestContent) => void;
  onClose?: () => void;
}) {
  const all = materialRequestsCopy[locale];
  const copy = all.form;
  const id = useId();
  const [workItemId, setWorkItemId] = useState(
    () => workItems.find((item) => item.id === request?.workItemId || item.code === request?.itemCode)?.id ?? "",
  );
  const [rows, setRows] = useState<Row[]>(() => startRows(request));
  const [neededBy, setNeededBy] = useState(request && request.neededBy >= today ? request.neededBy : "");
  const [place, setPlace] = useState(request?.place ?? "");
  const [note, setNote] = useState(request?.note ?? "");
  const [reason, setReason] = useState(request?.overNeedReason ?? "");
  const [incomplete, setIncomplete] = useState(false);

  const item = workItems.find((candidate) => candidate.id === workItemId);
  const need = checkNeed(item, rows);
  const change = (key: string, values: Partial<Row>) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...values } : row)));

  function chooseMaterial(row: Row, material: string) {
    // Picking a material the line needs brings its unit along.
    const known = item?.materials?.find((entry) => materialKey(entry.name, "") === materialKey(material, ""));
    change(row.key, known ? { material, unit: known.unit } : { material });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const lines = rows.map((row) => ({
      material: row.material.trim(),
      detail: row.detail.trim() || null,
      unit: row.unit.trim(),
      quantity: quantityInput(row.quantity),
    }));
    const ready = lines.every((line) => line.material && line.unit && line.quantity);
    if (!item || !ready || !neededBy || !place.trim() || (need.over && !reason.trim())) {
      setIncomplete(true);
      return;
    }
    setIncomplete(false);
    onSend({
      workItemId: item.id,
      neededBy,
      place: place.trim(),
      note: note.trim() || null,
      overNeedReason: need.over ? reason.trim() : null,
      lines: lines.map((line) => ({ ...line, quantity: line.quantity as string })),
    });
  }

  if (workItems.length === 0) return <p className="text-muted-foreground text-sm">{copy.noLines}</p>;
  let problem = error;
  if (incomplete) problem = need.over && !reason.trim() ? all.errors.reason : copy.checkFields;

  return (
    <form
      onSubmit={submit}
      noValidate
      lang={locale}
      dir={locale === "ar" ? "rtl" : "ltr"}
      className="grid gap-5 rounded-lg border p-4 sm:p-5"
      data-testid="material-request-form"
    >
      <div className="grid gap-1">
        <h3 className="text-base font-semibold">
          {request ? interpolate(copy.changeTitle, { number: requestLabel(request.number) }) : copy.title}
        </h3>
        <p className="text-muted-foreground text-sm">
          {request?.decisionNote ? <bdi dir="auto">{request.decisionNote}</bdi> : copy.intro}
        </p>
      </div>

      <div className="grid gap-2">
        <Label htmlFor={`${id}-line`}>{copy.boqLine}</Label>
        <div className="*:w-full">
          <NativeSelect id={`${id}-line`} value={workItemId} onChange={(event) => setWorkItemId(event.target.value)}>
            <option value="">{copy.pickLine}</option>
            {workItems.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                {`${candidate.code} · ${oneLanguage(candidate.description, locale).slice(0, 120)}`}
              </option>
            ))}
          </NativeSelect>
        </div>
        {item ? <NeedSummary item={item} locale={locale} managerAsks={managerAsks} /> : null}
      </div>

      <div className="grid gap-4">
        <datalist id={`${id}-materials`}>
          {(item?.materials ?? []).map((material) => (
            <option key={materialKey(material.name, material.unit)} value={material.name} />
          ))}
        </datalist>
        {rows.map((row, index) => (
          <fieldset
            key={row.key}
            className="grid gap-3 border-0 border-t p-0 pt-4 sm:grid-cols-[2fr_1.4fr_1fr_1fr_auto]"
          >
            <div className="grid gap-2">
              <Label htmlFor={`${row.key}-material`}>{copy.material}</Label>
              <Input
                id={`${row.key}-material`}
                list={`${id}-materials`}
                dir="auto"
                className="rtl:text-right"
                maxLength={160}
                value={row.material}
                onChange={(event) => chooseMaterial(row, event.target.value)}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`${row.key}-detail`}>{copy.detail}</Label>
              <Input
                id={`${row.key}-detail`}
                dir="auto"
                className="rtl:text-right"
                maxLength={200}
                placeholder={copy.detailHint}
                value={row.detail}
                onChange={(event) => change(row.key, { detail: event.target.value })}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`${row.key}-quantity`}>{copy.quantity}</Label>
              <Input
                id={`${row.key}-quantity`}
                inputMode="decimal"
                autoComplete="off"
                aria-invalid={incomplete && !quantityInput(row.quantity)}
                value={row.quantity}
                onChange={(event) => change(row.key, { quantity: event.target.value })}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`${row.key}-unit`}>{copy.unit}</Label>
              <Input
                id={`${row.key}-unit`}
                dir="auto"
                className="rtl:text-right"
                maxLength={20}
                placeholder={copy.unitHint}
                value={row.unit}
                onChange={(event) => change(row.key, { unit: event.target.value })}
              />
            </div>
            {rows.length > 1 ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="self-end justify-self-end"
                aria-label={interpolate(copy.removeLine, { n: index + 1 })}
                title={interpolate(copy.removeLine, { n: index + 1 })}
                onClick={() => setRows((current) => current.filter((candidate) => candidate.key !== row.key))}
              >
                <Trash2 aria-hidden="true" />
              </Button>
            ) : null}
          </fieldset>
        ))}
        {rows.length < 20 ? (
          <Button
            type="button"
            variant="outline"
            className="w-fit"
            onClick={() => setRows((current) => [...current, emptyRow()])}
          >
            <Plus aria-hidden="true" />
            {copy.addLine}
          </Button>
        ) : null}
      </div>

      {need.over ? (
        <div className="border-warning bg-warning-bg grid gap-3 rounded-lg border p-4" role="status">
          <div className="grid gap-1 text-sm">
            <p className="font-semibold">{copy.overTitle}</p>
            {need.unlisted.length > 0 ? <p>{interpolate(copy.unlisted, { names: need.unlisted.join("، ") })}</p> : null}
            <p>{copy.overText}</p>
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`${id}-reason`}>{copy.reason}</Label>
            <Textarea
              id={`${id}-reason`}
              dir="auto"
              className="bg-background"
              maxLength={1000}
              value={reason}
              aria-invalid={incomplete && !reason.trim()}
              onChange={(event) => setReason(event.target.value)}
            />
          </div>
        </div>
      ) : null}

      <div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor={`${id}-date`}>{copy.neededBy}</Label>
          <Input
            id={`${id}-date`}
            type="date"
            min={today}
            value={neededBy}
            onChange={(event) => setNeededBy(event.target.value)}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${id}-place`}>{copy.place}</Label>
          <Input
            id={`${id}-place`}
            dir="auto"
            className="rtl:text-right"
            maxLength={200}
            placeholder={copy.placeHint}
            value={place}
            onChange={(event) => setPlace(event.target.value)}
          />
        </div>
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor={`${id}-note`}>{copy.note}</Label>
          <Textarea
            id={`${id}-note`}
            dir="auto"
            maxLength={1000}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </div>
      </div>

      {problem ? (
        <p role="alert" className="text-destructive text-sm">
          {problem}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? copy.sending : request ? copy.resend : copy.send}
        </Button>
        {onClose ? (
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            {all.close}
          </Button>
        ) : null}
      </div>
    </form>
  );
}

function NeedSummary({ item, locale, managerAsks }: { item: WorkItem; locale: DashboardLocale; managerAsks: boolean }) {
  const all = materialRequestsCopy[locale];
  const copy = all.form;
  return (
    <div className="bg-muted/50 grid gap-1 rounded-md p-3 text-sm">
      {item.signedQuantity ? (
        <p>
          {interpolate(copy.signed, { quantity: quantityText(item.signedQuantity, locale), unit: item.unit ?? "" })}
        </p>
      ) : null}
      {item.materials ? (
        <ul className="grid gap-1" aria-label={copy.needTitle}>
          {item.materials.map((material) => (
            <li key={materialKey(material.name, material.unit)}>
              {interpolate(copy.needRow, {
                name: material.name,
                need: quantityText(material.need, locale),
                asked: quantityText(material.askedBefore, locale),
                unit: material.unit,
              })}
            </li>
          ))}
        </ul>
      ) : (
        <p>{managerAsks ? copy.unknownForManager : copy.unknown}</p>
      )}
      <p className={item.consultantApproval === "approved" ? "text-muted-foreground" : "font-medium"}>
        {all.approval[item.consultantApproval]}
      </p>
    </div>
  );
}
