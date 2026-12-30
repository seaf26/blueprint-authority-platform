"use client";

import { useId, useState } from "react";

import Link from "next/link";

import { StatusBadge, type StatusKey } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatMoneyMinor } from "@/lib/i18n/money.mjs";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import { quantityText, requestLabel } from "@/lib/purchasing/material-requests";
import {
  asName,
  type PriceRequest,
  type PriceRequestBoard,
  type PriceRequestStatus,
  priceRequestLabel,
  priceRequestsCopy,
} from "@/lib/purchasing/price-requests";
import { orderLabel } from "@/lib/purchasing/purchase-orders";

import { ChooseStep, PlanLine } from "./choose-step";
import { dayText } from "./day-text";
import { OfferStep } from "./offer-step";
import { OffersTable } from "./offers-table";
import type { SaveFile, SaveStep } from "./price-requests-workspace";
import { StepPanel } from "./step-panel";
import { SupplierPicker } from "./supplier-picker";

const TONES: Record<PriceRequestStatus, StatusKey> = {
  asking: "in-review",
  "waiting-director": "pending",
  chosen: "approved",
  cancelled: "rejected",
};

type Step =
  | { kind: "offer" | "choose"; offerId: string }
  | { kind: "remind" | "suppliers" | "cancel" | "approve" | "send-back" };

export function PriceRequestCard({
  locale,
  board,
  request,
  base,
  printHref,
  ordersHref,
  save,
  saveFile,
}: {
  locale: DashboardLocale;
  board: PriceRequestBoard;
  request: PriceRequest;
  base: string;
  printHref: string;
  ordersHref: string;
  save: SaveStep;
  saveFile: SaveFile;
}) {
  const copy = priceRequestsCopy[locale];
  const [step, setStep] = useState<Step | null>(null);
  const number = priceRequestLabel(request.number);
  const time = (value: string) => formatProjectDateTime(value, locale, board.timeZone);

  return (
    <article className="grid gap-4 rounded-lg border p-4 sm:p-5" aria-labelledby={`price-request-${request.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 gap-1 text-sm">
          <h2 id={`price-request-${request.id}`} className="text-base font-semibold">
            <bdi dir="ltr">{number}</bdi>
            {" · "}
            <bdi dir="ltr">{request.itemCode}</bdi>{" "}
            <bdi dir="auto">{oneLanguage(request.itemDescription ?? "", locale)}</bdi>
          </h2>
          <p>
            {interpolate(copy.neededOn, { date: dayText(request.neededBy, locale) })}
            {" · "}
            {interpolate(copy.answerBy, { date: dayText(request.answerBy, locale) })}
          </p>
          <p className="text-muted-foreground">
            {interpolate(copy.forMaterial, { number: requestLabel(request.materialRequestNumber) })}
            {" · "}
            {interpolate(copy.askedBy, { name: asName(request.askedBy), date: time(request.askedAt) })}
          </p>
        </div>
        <StatusBadge status={TONES[request.status]}>{copy.status[request.status]}</StatusBadge>
      </div>

      <section className="grid gap-1 text-sm" aria-label={copy.quantities}>
        <ul>
          {request.lines.map((line) => (
            <li key={line.id}>
              <bdi dir="auto">{[line.material, line.detail].filter(Boolean).join(" · ")}</bdi>
              {": "}
              {quantityText(line.quantity, locale)} <bdi dir="auto">{line.unit}</bdi>
            </li>
          ))}
        </ul>
        <p className="text-muted-foreground">{interpolate(copy.deliverTo, { place: asName(request.deliverTo) })}</p>
      </section>

      <ChoiceSummary locale={locale} timeZone={board.timeZone} request={request} ordersHref={ordersHref} />

      <OffersTable
        locale={locale}
        timeZone={board.timeZone}
        today={board.today}
        request={request}
        base={base}
        saveFile={saveFile}
        onType={(offerId) => setStep({ kind: "offer", offerId })}
        onChoose={(offerId) => setStep({ kind: "choose", offerId })}
      />

      {step ? (
        <OpenStep
          key={`${step.kind}-${"offerId" in step ? step.offerId : ""}`}
          locale={locale}
          board={board}
          request={request}
          step={step}
          base={base}
          save={save}
          onClose={() => setStep(null)}
        />
      ) : (
        <CardButtons locale={locale} board={board} request={request} printHref={printHref} open={setStep} />
      )}

      <details className="text-sm">
        <summary className="text-muted-foreground w-fit cursor-pointer">{copy.history}</summary>
        <ol className="mt-2 grid gap-2">
          {request.history.map((event, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: history only grows at its end.
            <li key={index}>
              {copy.actions[event.action]} · <bdi dir="auto">{event.by}</bdi> · {time(event.at)}
              {event.suppliers.length > 0 ? (
                <span className="text-muted-foreground block">
                  <bdi dir="auto">{event.suppliers.join(locale === "ar" ? "، " : ", ")}</bdi>
                </span>
              ) : null}
              {event.note ? (
                <span className="text-muted-foreground block">
                  <bdi dir="auto">{event.note}</bdi>
                </span>
              ) : null}
            </li>
          ))}
        </ol>
      </details>
    </article>
  );
}

function CardButtons({
  locale,
  board,
  request,
  printHref,
  open,
}: {
  locale: DashboardLocale;
  board: PriceRequestBoard;
  request: PriceRequest;
  printHref: string;
  open: (step: Step) => void;
}) {
  const copy = priceRequestsCopy[locale];
  const asked = request.offers.map((offer) => offer.supplierId);
  const more = request.canEdit && asked.length < 10 && board.suppliers.some((supplier) => !asked.includes(supplier.id));
  return (
    <div className="flex flex-wrap gap-2 border-t pt-4">
      {request.canDecide ? (
        <>
          <Button type="button" onClick={() => open({ kind: "approve" })}>
            {copy.approve}
          </Button>
          <Button type="button" variant="outline" onClick={() => open({ kind: "send-back" })}>
            {copy.sendBack}
          </Button>
        </>
      ) : null}
      {request.canRemind ? (
        <Button type="button" variant="outline" onClick={() => open({ kind: "remind" })}>
          {copy.remind}
        </Button>
      ) : null}
      {more ? (
        <Button type="button" variant="outline" onClick={() => open({ kind: "suppliers" })}>
          {copy.addSuppliers}
        </Button>
      ) : null}
      <Button asChild variant="ghost">
        <Link href={printHref}>{copy.print}</Link>
      </Button>
      {request.canCancel ? (
        <Button type="button" variant="ghost" onClick={() => open({ kind: "cancel" })}>
          {copy.cancelRequest}
        </Button>
      ) : null}
    </div>
  );
}

/** What was chosen and why, who must act now, or why nobody can. */
function ChoiceSummary({
  locale,
  timeZone,
  request,
  ordersHref,
}: {
  locale: DashboardLocale;
  timeZone: string;
  request: PriceRequest;
  ordersHref: string;
}) {
  const all = priceRequestsCopy[locale];
  const copy = all.summary;
  const { choice, decision } = request;
  const money = (minor: number) => formatMoneyMinor(minor, request.currency, locale);
  const time = (value: string) => formatProjectDateTime(value, locale, timeZone);
  const offer = request.offers.find((entry) => entry.id === choice?.offerId);

  if (!choice || !offer)
    return decision?.result === "sent-back" && request.status === "asking" ? (
      <div className="border-warning bg-warning-bg grid gap-1 rounded-lg border p-4 text-sm" role="note">
        <p className="font-semibold">
          {interpolate(copy.sentBack, { name: asName(decision.by), date: time(decision.at) })}
        </p>
        {decision.note ? (
          <p>
            <bdi dir="auto">{decision.note}</bdi>
          </p>
        ) : null}
      </div>
    ) : null;

  const above = choice.totalMinor - choice.lowestTotalMinor;
  return (
    <div className="bg-muted/50 grid gap-1 rounded-lg p-4 text-sm" data-testid="choice-summary">
      <p className="text-base font-semibold">
        {interpolate(copy.chosen, { name: asName(offer.supplierName), amount: money(choice.totalMinor) })}
      </p>
      <p>
        {above > 0 ? interpolate(copy.moreThanLowest, { amount: money(above) }) : copy.lowest}
        {" · "}
        {interpolate(copy.by, { name: asName(choice.by), date: time(choice.at) })}
      </p>
      <PlanLine locale={locale} request={request} offer={offer} totalMinor={choice.totalMinor} />
      {choice.notLowestReason ? <Reason label={copy.notLowest} text={choice.notLowestReason} /> : null}
      {choice.fewSuppliersReason ? <Reason label={copy.few} text={choice.fewSuppliersReason} /> : null}
      {decision?.result === "approved" ? (
        <p className="font-medium">
          {interpolate(copy.approved, { name: asName(decision.by), date: time(decision.at) })}
          {decision.note ? (
            <span className="block font-normal">
              <bdi dir="auto">{decision.note}</bdi>
            </span>
          ) : null}
        </p>
      ) : null}
      {request.status === "chosen" && !decision ? <p>{copy.within}</p> : null}
      {request.status === "chosen" ? (
        <Button asChild size="sm" variant={request.orderNumber === null ? "default" : "outline"} className="mt-2 w-fit">
          <Link href={ordersHref}>
            {request.orderNumber === null
              ? copy.toOrder
              : interpolate(copy.order, { number: `\u2066${orderLabel(request.orderNumber)}\u2069` })}
          </Link>
        </Button>
      ) : null}
      {request.status === "waiting-director" ? <WaitingLine locale={locale} request={request} /> : null}
    </div>
  );
}

function Reason({ label, text }: { label: string; text: string }) {
  return (
    <p>
      <span className="font-medium">{label}: </span>
      <bdi dir="auto">{text}</bdi>
    </p>
  );
}

function WaitingLine({ locale, request }: { locale: DashboardLocale; request: PriceRequest }) {
  const copy = priceRequestsCopy[locale];
  if (request.canDecide) return <p className="font-semibold">{copy.forYou}</p>;
  if (request.approvers.length === 0) return <p className="text-destructive">{copy.nobody}</p>;
  return (
    <p className="font-medium">
      {interpolate(copy.waitingOn, { names: request.approvers.map(asName).join(locale === "ar" ? "، " : ", ") })}
    </p>
  );
}

function OpenStep({
  locale,
  board,
  request,
  step,
  base,
  save,
  onClose,
}: {
  locale: DashboardLocale;
  board: PriceRequestBoard;
  request: PriceRequest;
  step: Step;
  base: string;
  save: SaveStep;
  onClose: () => void;
}) {
  const copy = priceRequestsCopy[locale];
  const id = useId();
  const [note, setNote] = useState("");
  const [day, setDay] = useState(request.answerBy >= board.today ? request.answerBy : "");
  const [supplierIds, setSupplierIds] = useState<string[]>([]);
  const { recordVersion } = request;
  const shared = { saving: copy.saving, close: copy.close, onClose };
  const text = note.trim() || null;

  if (step.kind === "offer" || step.kind === "choose") {
    const offer = request.offers.find((entry) => entry.id === step.offerId);
    if (!offer) return null;
    if (step.kind === "offer") return <OfferStep {...{ locale, request, offer, base, save, onClose }} />;
    if (offer.totalMinor === null) return null;
    return (
      <ChooseStep
        {...{ locale, request, offer, base, save, onClose }}
        totalMinor={offer.totalMinor}
        rules={board.rules}
      />
    );
  }
  if (step.kind === "remind")
    return (
      <StepPanel
        {...shared}
        title={copy.remind}
        confirm={copy.confirmRemind}
        disabled={!day}
        onConfirm={() => save(`${base}/remind`, "POST", { answerBy: day, recordVersion })}
      >
        <p className="text-sm">{copy.remindText}</p>
        <div className="grid max-w-xs gap-2">
          <Label htmlFor={`${id}-day`}>{copy.form.answerBy}</Label>
          <Input
            id={`${id}-day`}
            type="date"
            min={board.today}
            value={day}
            onChange={(event) => setDay(event.target.value)}
          />
        </div>
      </StepPanel>
    );
  if (step.kind === "suppliers") {
    const passed = request.answerBy < board.today;
    const asked = request.offers.map((offer) => offer.supplierId);
    return (
      <StepPanel
        {...shared}
        title={copy.addSuppliers}
        confirm={copy.confirmAdd}
        disabled={passed || supplierIds.length === 0 || supplierIds.length + asked.length > 10}
        onConfirm={() => save(`${base}/add-suppliers`, "POST", { supplierIds, recordVersion })}
      >
        {passed ? (
          <p className="text-sm">{copy.passedDay}</p>
        ) : (
          <SupplierPicker
            locale={locale}
            id={`${id}-more`}
            suppliers={board.suppliers.filter((supplier) => !asked.includes(supplier.id))}
            chosen={supplierIds}
            onChange={setSupplierIds}
          />
        )}
        {supplierIds.length + asked.length > 10 ? <p className="text-sm">{copy.form.tooMany}</p> : null}
      </StepPanel>
    );
  }

  const amount = request.choice ? formatMoneyMinor(request.choice.totalMinor, request.currency, locale) : "";
  const words = {
    approve: { title: copy.approve, label: copy.noteApprove, confirm: interpolate(copy.confirmApprove, { amount }) },
    "send-back": { title: copy.sendBack, label: copy.noteBack, confirm: copy.confirmBack },
    cancel: { title: copy.confirmCancel, label: copy.cancelReason, confirm: copy.confirmCancel },
  }[step.kind];
  return (
    <StepPanel
      {...shared}
      title={words.title}
      confirm={words.confirm}
      disabled={step.kind !== "approve" && !text}
      onConfirm={() =>
        step.kind === "cancel"
          ? save(`${base}/cancel`, "POST", { note: text, recordVersion })
          : save(`${base}/decide`, "POST", { decision: step.kind, note: text, recordVersion })
      }
    >
      {step.kind === "cancel" ? <p className="text-sm">{copy.cancelText}</p> : null}
      <div className="grid gap-2">
        <Label htmlFor={`${id}-note`}>{words.label}</Label>
        <Textarea
          id={`${id}-note`}
          dir="auto"
          maxLength={1000}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </div>
    </StepPanel>
  );
}
