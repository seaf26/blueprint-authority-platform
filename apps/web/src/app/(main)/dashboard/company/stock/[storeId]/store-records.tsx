"use client";

import { type ReactNode, useEffect, useState } from "react";

import Link from "next/link";

import { StatusBadge, type StatusKey } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import {
  amount,
  materialName,
  overPlan,
  quantityFrom,
  STOCK_TIME_ZONE,
  type StockIssue,
  type StockMovement,
  type StockReceipt,
  type StoreMaterial,
  type StorePage,
} from "@/lib/company/stock";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import { put, stockCopy } from "@/lib/i18n/stock-copy";

import { box, Field, NoteLine, QuantityInput, tall, useStockSend } from "../stock-parts";
import { PHOTO_TYPES, PlanCheck } from "./store-forms";
import { WarningSettings } from "./store-warning-settings";

const ISSUE_BADGE: Record<StockIssue["state"], StatusKey> = {
  asked: "pending",
  "handed-over": "in-review",
  confirmed: "approved",
  questioned: "at-risk",
  cancelled: "pending",
  "taken-back": "rejected",
};
const RECEIPT_BADGE: Record<StockReceipt["state"], StatusKey> = {
  "on-hold": "in-review",
  "in-store": "approved",
  refused: "rejected",
  "taken-back": "rejected",
};
export type RowProps = { locale: DashboardLocale; page: StorePage };

export const when = (value: string | null, locale: DashboardLocale) =>
  value ? formatProjectDateTime(value, locale, STOCK_TIME_ZONE) : "";

export function Row({
  id,
  title,
  badge,
  value,
  children,
}: {
  id: string;
  title: ReactNode;
  badge: ReactNode;
  value: string;
  children: ReactNode;
}) {
  return (
    <li
      id={`stock-${id}`}
      className="target:bg-muted/60 -mx-2 flex scroll-mt-20 flex-col gap-2 rounded-md px-2 py-4 not-last:border-b"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-56">{title}</div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-semibold tabular-nums">{value}</span>
          {badge}
        </div>
      </div>
      {children}
    </li>
  );
}

/** Says who wrote what and when, one short line each. */
export function Lines({ lines }: { lines: (string | null | false)[] }) {
  return (
    <div className="text-muted-foreground space-y-0.5 text-sm">
      {lines.filter(Boolean).map((line) => (
        <p key={line as string} dir="auto">
          {line}
        </p>
      ))}
    </div>
  );
}

/** A small form inside a record for a step that needs a reason. */
export function ReasonStep({
  label,
  help,
  question,
  busy,
  cancel,
  onSend,
  onCancel,
}: {
  label: string;
  help?: string;
  question: string;
  busy: boolean;
  /** Left out when the reason is the only thing this step asks for. */
  cancel?: string;
  onSend: (reason: string) => void;
  onCancel?: () => void;
}) {
  const [reason, setReason] = useState("");
  return (
    <form
      className="bg-muted/40 flex flex-col gap-3 rounded-md p-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (reason.trim()) onSend(reason.trim());
      }}
    >
      <Field label={question} help={help}>
        <input
          className={box}
          dir="auto"
          required
          maxLength={300}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className={tall} disabled={busy}>
          {label}
        </Button>
        {cancel ? (
          <Button type="button" variant="outline" className={tall} disabled={busy} onClick={onCancel}>
            {cancel}
          </Button>
        ) : null}
      </div>
    </form>
  );
}

function HandOver({
  locale,
  page,
  issue,
  material,
  onClose,
}: RowProps & { issue: StockIssue; material: StoreMaterial | undefined; onClose: () => void }) {
  const { copy, busy, note, setNote, send } = useStockSend(locale);
  const [commandId] = useState(() => crypto.randomUUID());
  const [typed, setTyped] = useState(String(issue.askedQuantity ?? ""));
  const [reason, setReason] = useState(issue.overPlanReason ?? "");
  const quantity = quantityFrom(typed);
  const has = material?.quantity ?? 0;

  async function submit() {
    if (!quantity) return setNote({ tone: "bad", text: copy.errors.VALIDATION_FAILED });
    const body = {
      commandId,
      recordVersion: issue.recordVersion,
      quantity,
      reason: overPlan(page.work, issue.workItemId, issue.materialId, quantity) ? reason.trim() || null : null,
      savedOnSiteAt: null,
    };
    const path = `/issues/${issue.id}/steps/hand-over`;
    const sent = await send(path, "POST", body, () => ({
      kind: "stock-give",
      contractId: page.store.contractId,
      label: `${material ? materialName(material, locale) : ""} · ${amount(quantity, locale)} ${material?.unit ?? ""}`,
      steps: [{ url: `/api/company/stock${path}`, json: { ...body, savedOnSiteAt: new Date().toISOString() } }],
    }));
    if (sent.status === "saved") onClose();
  }

  return (
    <form
      className="bg-muted/40 flex flex-col gap-3 rounded-md p-3"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="grid items-end gap-3 sm:grid-cols-2">
        <Field label={copy.quantity}>
          <QuantityInput value={typed} unit={material?.unit} onChange={setTyped} />
        </Field>
        {page.balancesHidden ? null : (
          <p className="pb-2 text-sm">
            {copy.inStore}: <span className="font-semibold tabular-nums">{amount(has, locale)}</span>
          </p>
        )}
      </div>
      {!page.balancesHidden && quantity !== null && quantity > has ? (
        <p className="text-warning text-sm font-medium">{`\u25B2 ${copy.notEnough}`}</p>
      ) : null}
      <PlanCheck
        locale={locale}
        copy={copy}
        work={page.work}
        workItemId={issue.workItemId}
        materialId={issue.materialId}
        quantity={quantity ?? 0}
        reason={reason}
        onReason={setReason}
      />
      <NoteLine note={note} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className={tall} disabled={busy}>
          {busy ? copy.saving : copy.handOver}
        </Button>
        <Button type="button" variant="outline" className={tall} disabled={busy} onClick={onClose}>
          {copy.cancel}
        </Button>
      </div>
    </form>
  );
}

export function IssueRow({ locale, page, issue }: RowProps & { issue: StockIssue }) {
  const { copy, busy, note, send } = useStockSend(locale);
  const [open, setOpen] = useState<"hand-over" | "not-received" | "take-back" | null>(null);
  const material = page.materials.find((one) => one.id === issue.materialId);
  const quantity = issue.quantity ?? issue.askedQuantity;
  const label = `${material ? materialName(material, locale) : ""} · ${amount(quantity, locale)} ${material?.unit ?? ""}`;

  async function step(name: string, body: Record<string, unknown>, keep = false) {
    const path = `/issues/${issue.id}/steps/${name}`;
    const json = { ...body, recordVersion: issue.recordVersion };
    const sent = await send(
      path,
      "POST",
      json,
      keep
        ? () => ({
            kind: "stock-confirm",
            contractId: page.store.contractId,
            label,
            steps: [{ url: `/api/company/stock${path}`, json }],
          })
        : undefined,
    );
    if (sent.status === "saved" || sent.status === "kept") setOpen(null);
  }

  return (
    <Row
      id={issue.id}
      value={`${amount(quantity, locale)} ${material?.unit ?? ""}`}
      badge={
        <StatusBadge status={ISSUE_BADGE[issue.state]}>
          {issue.delivery && issue.state === "handed-over" ? copy.directState : copy.issueStates[issue.state]}
        </StatusBadge>
      }
      title={
        <>
          <p className="font-medium">
            <bdi>{material ? materialName(material, locale) : ""}</bdi>
          </p>
          <p className="text-sm">
            <bdi>{issue.itemCode}</bdi>
            {issue.workArea ? (
              <>
                {" · "}
                <bdi>{issue.workArea}</bdi>
              </>
            ) : null}
          </p>
        </>
      }
    >
      <Lines
        lines={[
          put(issue.handedAt ? copy.issue : copy.request, { number: amount(issue.number, locale) }),
          issue.askedBy &&
            issue.askedAt &&
            put(copy.askedBy, { name: issue.askedBy, when: when(issue.askedAt, locale) }),
          issue.handedBy && put(copy.handedBy, { name: issue.handedBy, when: when(issue.handedAt, locale) }),
          issue.savedOnSiteAt && put(copy.savedOnSite, { when: when(issue.savedOnSiteAt, locale) }),
          issue.confirmedBy &&
            issue.state === "confirmed" &&
            put(copy.confirmedBy, { name: issue.confirmedBy, when: when(issue.confirmedAt, locale) }),
          issue.takenBackReason && put(copy.undone, { reason: issue.takenBackReason }),
        ]}
      />
      {issue.state === "questioned" && issue.questionReason ? (
        <p className="text-warning text-sm font-medium">{put(copy.siteSays, { reason: issue.questionReason })}</p>
      ) : null}
      {issue.state === "questioned" && issue.delivery ? (
        <>
          <p className="text-sm">{put(copy.undoDelivery, { number: amount(issue.delivery.number, locale) })}</p>
          <Button asChild variant="outline" className={`${tall} self-start`}>
            <a href={`#stock-${issue.delivery.id}`}>
              {put(copy.seeDelivery, { number: amount(issue.delivery.number, locale) })}
            </a>
          </Button>
        </>
      ) : null}
      {issue.overPlan && issue.state !== "cancelled" && issue.state !== "taken-back" ? (
        <p className="text-warning text-sm font-medium">
          {`\u25B2 ${issue.overPlanReason ? put(copy.overLine, { reason: issue.overPlanReason }) : copy.overNoReason}`}
        </p>
      ) : null}
      {open === "hand-over" ? (
        <HandOver locale={locale} page={page} issue={issue} material={material} onClose={() => setOpen(null)} />
      ) : open === "not-received" ? (
        <ReasonStep
          label={copy.notReceived}
          question={copy.notReceivedReason}
          busy={busy}
          cancel={copy.cancel}
          onSend={(reason) => void step("confirm", { received: false, reason }, true)}
          onCancel={() => setOpen(null)}
        />
      ) : open === "take-back" ? (
        <ReasonStep
          label={copy.takeBack}
          help={copy.takeBackHelp}
          question={copy.reason}
          busy={busy}
          cancel={copy.cancel}
          onSend={(reason) => void step("take-back", { reason })}
          onCancel={() => setOpen(null)}
        />
      ) : (
        <div className="flex flex-wrap gap-2 empty:hidden">
          {issue.can.handOver ? (
            <Button className={tall} disabled={busy} onClick={() => setOpen("hand-over")}>
              {copy.handOver}
            </Button>
          ) : null}
          {issue.can.confirm ? (
            <>
              <Button
                className={tall}
                disabled={busy}
                onClick={() => void step("confirm", { received: true, reason: null }, true)}
              >
                {copy.received}
              </Button>
              {issue.state === "handed-over" ? (
                <Button variant="outline" className={tall} disabled={busy} onClick={() => setOpen("not-received")}>
                  {copy.notReceived}
                </Button>
              ) : null}
            </>
          ) : null}
          {issue.can.cancel ? (
            <Button variant="ghost" className={tall} disabled={busy} onClick={() => void step("cancel", {})}>
              {copy.cancelRequest}
            </Button>
          ) : null}
          {issue.can.takeBack ? (
            <Button variant="ghost" className={tall} disabled={busy} onClick={() => setOpen("take-back")}>
              {copy.takeBack}
            </Button>
          ) : null}
        </div>
      )}
      <NoteLine note={note} />
    </Row>
  );
}

export function ReceiptRow({ locale, page, receipt }: RowProps & { receipt: StockReceipt }) {
  const { copy, busy, note, setNote, send } = useStockSend(locale);
  const [undoing, setUndoing] = useState(false);
  const material = page.materials.find((one) => one.id === receipt.materialId);
  const difference = Math.round((receipt.countedQuantity - receipt.noteQuantity) * 1000) / 1000;
  const withUnit = (value: number) => `${amount(value, locale)} ${material?.unit ?? ""}`;
  const step = (name: string, body: Record<string, unknown> = {}) =>
    send(`/receipts/${receipt.id}/steps/${name}`, "POST", { ...body, recordVersion: receipt.recordVersion });

  async function addPhoto(file: File | undefined) {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) return setNote({ tone: "bad", text: copy.photoHelp });
    const form = new FormData();
    form.set("file", file, file.name);
    await send(`/receipts/${receipt.id}/photo`, "POST", form);
  }

  return (
    <Row
      id={receipt.id}
      value={withUnit(receipt.goodQuantity)}
      badge={
        <StatusBadge status={RECEIPT_BADGE[receipt.state]}>
          {receipt.direct && receipt.state === "in-store" ? copy.directState : copy.receiptStates[receipt.state]}
        </StatusBadge>
      }
      title={
        <>
          <p className="font-medium">
            <bdi>{material ? materialName(material, locale) : ""}</bdi>
          </p>
          {receipt.supplier ? (
            <p className="text-sm">
              <bdi>{receipt.supplier}</bdi>
            </p>
          ) : null}
        </>
      }
    >
      <Lines
        lines={[
          put(copy.delivery, { number: amount(receipt.number, locale) }) +
            (receipt.noteNumber ? ` · ${put(copy.noteLine, { number: receipt.noteNumber })}` : ""),
          receipt.receivedBy &&
            put(copy.receivedBy, { name: receipt.receivedBy, when: when(receipt.receivedAt, locale) }),
          receipt.savedOnSiteAt && put(copy.savedOnSite, { when: when(receipt.savedOnSiteAt, locale) }),
          receipt.refusedQuantity > 0 &&
            put(copy.refusedLine, {
              quantity: withUnit(receipt.refusedQuantity),
              reason: receipt.refusedReason ?? "",
            }),
          difference !== 0 &&
            put(difference < 0 ? copy.shorter : copy.longer, { quantity: withUnit(Math.abs(difference)) }),
          receipt.inspection && receipt.state !== "taken-back" && copy.inspections[receipt.inspection],
          receipt.takenBackReason && put(copy.undone, { reason: receipt.takenBackReason }),
        ]}
      />
      {undoing ? (
        <ReasonStep
          label={copy.takeBack}
          help={copy.takeBackHelp}
          question={copy.reason}
          busy={busy}
          cancel={copy.cancel}
          onSend={(reason) =>
            void step("take-back", { reason }).then((sent) => {
              if (sent.status === "saved") setUndoing(false);
            })
          }
          onCancel={() => setUndoing(false)}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-2 empty:hidden">
          {receipt.can.inspect && !receipt.formId ? (
            <Button className={tall} disabled={busy} onClick={() => void step("inspect")}>
              {copy.sendInspection}
            </Button>
          ) : null}
          {receipt.formId && page.store.projectId ? (
            <Button asChild className={tall} variant={receipt.can.inspect ? "default" : "outline"}>
              <Link
                href={`/dashboard/site/forms/${receipt.formId}?projectId=${page.store.projectId}&contractId=${page.store.contractId}`}
                prefetch={false}
              >
                {copy.openForm}
              </Link>
            </Button>
          ) : null}
          {receipt.can.settle ? (
            <Button className={tall} disabled={busy} onClick={() => void step("settle")}>
              {receipt.inspection === "accepted" ? copy.settleAccepted : copy.settleRefused}
            </Button>
          ) : null}
          {receipt.hasPhoto ? (
            <Button asChild variant="outline" className={tall}>
              <a href={`/api/company/stock/receipts/${receipt.id}/photo`} target="_blank" rel="noopener">
                {copy.openPhoto}
              </a>
            </Button>
          ) : null}
          {receipt.can.photo ? (
            <label className="hover:bg-muted has-focus-visible:ring-ring/50 inline-flex min-h-11 cursor-pointer items-center rounded-lg border px-4 text-sm font-medium has-focus-visible:ring-3">
              {copy.addPhoto}
              <input
                type="file"
                accept={PHOTO_TYPES}
                className="sr-only"
                disabled={busy}
                onChange={(e) => void addPhoto(e.target.files?.[0])}
              />
            </label>
          ) : null}
          {receipt.can.takeBack ? (
            <Button variant="ghost" className={tall} disabled={busy} onClick={() => setUndoing(true)}>
              {copy.takeBack}
            </Button>
          ) : null}
        </div>
      )}
      <NoteLine note={note} />
    </Row>
  );
}

export function MaterialRow({
  locale,
  page,
  material,
  onCount,
}: RowProps & { material: StoreMaterial; onCount: () => void }) {
  const copy = stockCopy[locale];
  const [open, setOpen] = useState(false);
  const [settings, setSettings] = useState(false);
  const [history, setHistory] = useState<StockMovement[] | null>(null);
  const [failed, setFailed] = useState(false);
  const name = materialName(material, locale);
  const countOpen = page.stocktakes.some((count) => ["counting", "explain", "waiting"].includes(count.state));
  const low = page.low.some((one) => one.materialId === material.id);

  // `page` is new after every saved entry, so an open history shows that entry too.
  useEffect(() => {
    if (!open || page.balancesHidden) return;
    let left = false;
    fetch(`/api/company/stock/stores/${page.store.id}/materials/${material.id}`, { cache: "no-store" })
      .then(async (response) => {
        const body = (await response.json()) as { data?: { movements?: StockMovement[] } };
        if (!response.ok || !body.data?.movements) throw new Error("not loaded");
        if (left) return;
        setHistory(body.data.movements);
        setFailed(false);
      })
      .catch(() => {
        if (!left) setFailed(true);
      });
    return () => {
      left = true;
    };
  }, [open, page, material.id]);

  return (
    <li className="flex flex-col gap-2 py-3 not-last:border-b">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p className="min-w-0 flex-1 basis-40 font-medium">
          <bdi>{name}</bdi>
          {material.needsCount ? (
            <span className="text-warning ms-2 text-sm">{`\u25B2 ${copy.needsCount}`}</span>
          ) : null}
          {low ? <span className="text-warning ms-2 text-sm">{`\u25B2 ${copy.low}`}</span> : null}
          {material.lowest ? (
            <span className="text-muted-foreground block text-sm font-normal">
              {put(copy.lowestLine, { quantity: `${amount(material.lowest.quantity, locale)} ${material.unit}` })}
            </span>
          ) : null}
        </p>
        <p className="tabular-nums">
          {page.balancesHidden ? (
            <span className="text-muted-foreground text-sm">{copy.beingCounted}</span>
          ) : (
            <>
              <span className="text-lg font-semibold">{amount(material.quantity, locale)}</span>{" "}
              <bdi className="text-muted-foreground text-sm">{material.unit}</bdi>
            </>
          )}
        </p>
        <div className="flex flex-wrap gap-1 empty:hidden">
          {page.store.can.keep && page.store.active && material.canCount && !countOpen ? (
            <Button variant={material.needsCount ? "default" : "ghost"} className={tall} onClick={onCount}>
              {copy.countOne}
              <span className="sr-only"> {name}</span>
            </Button>
          ) : null}
          {page.balancesHidden ? null : (
            <Button variant="ghost" className={tall} aria-expanded={open} onClick={() => setOpen(!open)}>
              {open ? copy.hideHistory : copy.history}
              <span className="sr-only"> {name}</span>
            </Button>
          )}
          {page.store.can.keep && page.store.active && material.active ? (
            <Button variant="ghost" className={tall} aria-expanded={settings} onClick={() => setSettings(!settings)}>
              {copy.warnings}
              <span className="sr-only"> {name}</span>
            </Button>
          ) : null}
        </div>
      </div>
      {settings ? (
        <WarningSettings key={material.lowest?.recordVersion ?? 0} locale={locale} page={page} material={material} />
      ) : null}
      {open && failed && !page.balancesHidden ? <NoteLine note={{ tone: "bad", text: copy.needsSignal }} /> : null}
      {open && history && !page.balancesHidden ? (
        <ul className="bg-muted/40 rounded-md px-3 text-sm">
          {history.map((move) => (
            <li key={move.id} className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 py-2 not-last:border-b">
              <span className="min-w-0">
                {copy.movementKinds[move.kind]}
                {move.receiptNumber !== null
                  ? ` · ${put(copy.delivery, { number: amount(move.receiptNumber, locale) })}`
                  : null}
                {move.issueNumber !== null
                  ? ` · ${put(copy.issue, { number: amount(move.issueNumber, locale) })}`
                  : null}
                {move.returnNumber !== null
                  ? ` · ${put(copy.returnName, { number: amount(move.returnNumber, locale) })}`
                  : null}
                {move.moveNumber !== null
                  ? ` · ${put(copy.moveName, { number: amount(move.moveNumber, locale) })}`
                  : null}
                {move.wasteNumber !== null
                  ? ` · ${put(copy.wasteName, { number: amount(move.wasteNumber, locale) })}`
                  : null}
                {move.countNumber !== null
                  ? ` · ${put(copy.countName, { number: amount(move.countNumber, locale) })}`
                  : null}
                {move.otherStore ? (
                  <>
                    {" · "}
                    <bdi>{move.otherStore}</bdi>
                  </>
                ) : null}
                {move.itemCode ? (
                  <>
                    {" · "}
                    <bdi>{move.itemCode}</bdi>
                  </>
                ) : null}
                <span className="text-muted-foreground block">
                  <bdi>{move.by}</bdi>
                  {locale === "ar" ? "، " : ", "}
                  {when(move.at, locale)}
                </span>
                {move.reason ? (
                  <span className="text-muted-foreground block" dir="auto">
                    {move.reason}
                  </span>
                ) : null}
              </span>
              <span className="text-end tabular-nums">
                <bdi dir="ltr">
                  {move.quantity > 0 ? `+${amount(move.quantity, locale)}` : amount(move.quantity, locale)}
                </bdi>
                <span className="text-muted-foreground block">
                  {copy.balance} {amount(move.balanceAfter, locale)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}
