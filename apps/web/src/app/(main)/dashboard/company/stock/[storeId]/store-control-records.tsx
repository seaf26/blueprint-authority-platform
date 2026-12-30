"use client";

import { type ReactNode, useState } from "react";

import { StatusBadge, type StatusKey } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import {
  amount,
  materialName,
  quantityFrom,
  type StockCountLine,
  type StockMove,
  type StockMoveOutcome,
  type StockReturn,
  type StockStocktake,
  type StockWaste,
} from "@/lib/company/stock";
import { put } from "@/lib/i18n/stock-copy";

import { box, Field, NoteLine, QuantityInput, tall, useStockSend } from "../stock-parts";
import { PHOTO_LIMIT, WASTE_PHOTO_TYPES } from "./store-control-forms";
import { Lines, ReasonStep, Row, type RowProps, when } from "./store-records";

const MOVE_BADGE: Record<StockMove["state"], StatusKey> = {
  "on-road": "in-review",
  received: "approved",
  difference: "at-risk",
  director: "at-risk",
  settled: "approved",
  "taken-back": "rejected",
};
const COUNT_BADGE: Record<StockStocktake["state"], StatusKey> = {
  counting: "in-review",
  explain: "at-risk",
  waiting: "pending",
  approved: "approved",
  recount: "rejected",
  cancelled: "pending",
};
const WASTE_BADGE: Record<StockWaste["state"], StatusKey> = {
  waiting: "pending",
  approved: "approved",
  refused: "rejected",
  "taken-back": "rejected",
};
const OUTCOMES: StockMoveOutcome[] = ["lost", "sender", "receiver"];

const joined = (names: (string | null)[], locale: RowProps["locale"]) =>
  names.filter(Boolean).join(locale === "ar" ? "، " : ", ");

/** The steps every record here shares: one call, and its small form closes once it is saved. */
function useSteps<Open extends string>(
  locale: RowProps["locale"],
  record: { list: string; id: string; version: number },
) {
  const stock = useStockSend(locale);
  const [open, setOpen] = useState<Open | null>(null);
  const step = async (name: string, body: Record<string, unknown> = {}) => {
    const sent = await stock.send(`/records/${record.list}/${record.id}/${name}`, "POST", {
      ...body,
      recordVersion: record.version,
    });
    if (sent.status === "saved") setOpen(null);
    return sent;
  };
  return { ...stock, open, setOpen, step };
}

export function ReturnRow({ locale, page, row }: RowProps & { row: StockReturn }) {
  const { copy, busy, note, open, setOpen, step } = useSteps<"undo">(locale, {
    list: "returns",
    id: row.id,
    version: row.recordVersion,
  });
  const material = page.materials.find((one) => one.id === row.materialId);
  return (
    <Row
      id={row.id}
      value={`${amount(row.quantity, locale)} ${material?.unit ?? ""}`}
      badge={
        <StatusBadge status={row.state === "in-store" ? "approved" : "rejected"}>
          {copy.returnStates[row.state]}
        </StatusBadge>
      }
      title={
        <>
          <p className="font-medium">
            <bdi>{material ? materialName(material, locale) : ""}</bdi>
          </p>
          <p className="text-sm">
            <bdi>{row.itemCode}</bdi>
          </p>
        </>
      }
    >
      <Lines
        lines={[
          put(copy.returnName, { number: amount(row.number, locale) }),
          row.returnedBy && put(copy.returnedBy, { name: row.returnedBy, when: when(row.returnedAt, locale) }),
          row.savedOnSiteAt && put(copy.savedOnSite, { when: when(row.savedOnSiteAt, locale) }),
          row.takenBackReason && put(copy.undone, { reason: row.takenBackReason }),
        ]}
      />
      {open === "undo" ? (
        <ReasonStep
          label={copy.takeBack}
          help={copy.takeBackHelp}
          question={copy.reason}
          busy={busy}
          cancel={copy.cancel}
          onSend={(reason) => void step("take-back", { reason })}
          onCancel={() => setOpen(null)}
        />
      ) : row.can.takeBack ? (
        <div>
          <Button variant="ghost" className={tall} disabled={busy} onClick={() => setOpen("undo")}>
            {copy.takeBack}
          </Button>
        </div>
      ) : null}
      <NoteLine note={note} />
    </Row>
  );
}

/** The receiving Storekeeper writes what arrived. Kept on the phone with no signal. */
function ArriveForm({ locale, page, row, onClose }: RowProps & { row: StockMove; onClose: () => void }) {
  const { copy, busy, note, setNote, send } = useStockSend(locale);
  const [commandId] = useState(() => crypto.randomUUID());
  const [typed, setTyped] = useState("");
  const [useBy, setUseBy] = useState("");
  const material = page.materials.find((one) => one.id === row.materialId);

  async function submit() {
    const quantity = quantityFrom(typed);
    if (quantity === null) return setNote({ tone: "bad", text: copy.errors.VALIDATION_FAILED });
    const path = `/records/moves/${row.id}/receive`;
    const body = {
      commandId,
      recordVersion: row.recordVersion,
      quantity,
      savedOnSiteAt: null,
      ...(useBy ? { useBy } : {}),
    };
    const sent = await send(path, "POST", body, () => ({
      kind: "stock-arrive",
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
      <Field label={copy.arrivedQuantity} help={copy.arrivedHelp}>
        <QuantityInput value={typed} unit={material?.unit} onChange={setTyped} />
      </Field>
      <Field label={copy.useByOptional} help={copy.useByOptionalHelp}>
        <input className={box} type="date" value={useBy} onChange={(e) => setUseBy(e.target.value)} />
      </Field>
      <NoteLine note={note} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className={tall} disabled={busy}>
          {busy ? copy.saving : copy.save}
        </Button>
        <Button type="button" variant="outline" className={tall} disabled={busy} onClick={onClose}>
          {copy.cancel}
        </Button>
      </div>
    </form>
  );
}

/** What happened to the difference: each answer says which balance it changes. */
function SettleForm({
  row,
  copy,
  busy,
  onSend,
  onCancel,
}: {
  row: StockMove;
  copy: ReturnType<typeof useStockSend>["copy"];
  busy: boolean;
  onSend: (outcome: StockMoveOutcome, reason: string) => void;
  onCancel: () => void;
}) {
  const [outcome, setOutcome] = useState<StockMoveOutcome | null>(null);
  const [reason, setReason] = useState("");
  const names: Record<StockMoveOutcome, string> = { lost: "", sender: row.from.name, receiver: row.to.name };
  return (
    <form
      className="bg-muted/40 flex flex-col gap-3 rounded-md p-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (outcome && reason.trim()) onSend(outcome, reason.trim());
      }}
    >
      <fieldset>
        <legend className="mb-1 text-sm font-medium">{copy.whatHappened}</legend>
        {OUTCOMES.filter((one) => one !== "lost" || (row.arrivedQuantity ?? 0) < row.sentQuantity).map((one) => (
          <label key={one} className="flex min-h-11 cursor-pointer items-start gap-3 py-2 text-sm">
            <input
              type="radio"
              name={`outcome-${row.id}`}
              value={one}
              required
              className="accent-primary mt-0.5 size-5 shrink-0"
              checked={outcome === one}
              onChange={() => setOutcome(one)}
            />
            <span>
              <span className="font-medium">{copy.outcomes[one]}</span>
              <span className="text-muted-foreground block text-xs">
                {put(copy.outcomeHelp[one], { store: names[one] })}
              </span>
            </span>
          </label>
        ))}
      </fieldset>
      <Field label={copy.reason}>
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
          {copy.settle}
        </Button>
        <Button type="button" variant="outline" className={tall} disabled={busy} onClick={onCancel}>
          {copy.cancel}
        </Button>
      </div>
    </form>
  );
}

export function MoveRow({ locale, page, row }: RowProps & { row: StockMove }) {
  const { copy, busy, note, open, setOpen, step } = useSteps<"arrive" | "settle" | "back" | "undo">(locale, {
    list: "moves",
    id: row.id,
    version: row.recordVersion,
  });
  const material = page.materials.find((one) => one.id === row.materialId);
  const other = row.direction === "out" ? row.to : row.from;
  const withUnit = (value: number | null) => `${amount(value, locale)} ${material?.unit ?? ""}`;
  const differs = row.arrivedQuantity !== null && row.arrivedQuantity !== row.sentQuantity;
  let form: ReactNode = null;
  if (open === "arrive") form = <ArriveForm locale={locale} page={page} row={row} onClose={() => setOpen(null)} />;
  if (open === "settle")
    form = (
      <SettleForm
        row={row}
        copy={copy}
        busy={busy}
        onSend={(outcome, reason) => void step("settle", { outcome, reason })}
        onCancel={() => setOpen(null)}
      />
    );
  if (open === "back")
    form = (
      <ReasonStep
        label={copy.sendBack}
        question={copy.sendBackReason}
        busy={busy}
        cancel={copy.cancel}
        onSend={(reason) => void step("reopen", { reason })}
        onCancel={() => setOpen(null)}
      />
    );
  if (open === "undo")
    form = (
      <ReasonStep
        label={copy.takeBack}
        help={copy.takeBackHelp}
        question={copy.reason}
        busy={busy}
        cancel={copy.cancel}
        onSend={(reason) => void step("take-back", { reason })}
        onCancel={() => setOpen(null)}
      />
    );

  return (
    <Row
      id={row.id}
      value={withUnit(row.arrivedQuantity ?? row.sentQuantity)}
      badge={<StatusBadge status={MOVE_BADGE[row.state]}>{copy.moveStates[row.state]}</StatusBadge>}
      title={
        <>
          <p className="font-medium">
            <bdi>{material ? materialName(material, locale) : ""}</bdi>
          </p>
          <p className="text-sm" dir="auto">
            {put(row.direction === "out" ? copy.moveTo : copy.moveFrom, { store: other.name })}
          </p>
        </>
      }
    >
      <Lines
        lines={[
          put(copy.moveName, { number: amount(row.number, locale) }),
          row.sentBy && put(copy.sentBy, { name: row.sentBy, when: when(row.sentAt, locale) }),
          row.carrier && put(copy.withCarrier, { carrier: row.carrier }),
          row.receivedBy && put(copy.arrivedBy, { name: row.receivedBy, when: when(row.receivedAt, locale) }),
          row.savedOnSiteAt && put(copy.savedOnSite, { when: when(row.savedOnSiteAt, locale) }),
          row.settledBy &&
            row.outcome &&
            put(copy.settledBy, {
              name: row.settledBy,
              outcome: copy.outcomes[row.outcome],
              reason: row.settleReason ?? "",
            }),
          row.approvedBy && put(copy.approvedBy, { names: row.approvedBy }),
          row.sentBackReason && put(copy.sentBackLine, { reason: row.sentBackReason }),
          row.takenBackReason && put(copy.undone, { reason: row.takenBackReason }),
        ]}
      />
      {differs ? (
        <p className={`text-sm font-medium ${row.waitsFor ? "text-warning" : ""}`}>
          {`${row.waitsFor ? "\u25B2 " : ""}${put(copy.arrivedLine, {
            sent: withUnit(row.sentQuantity),
            arrived: withUnit(row.arrivedQuantity),
          })}`}
        </p>
      ) : null}
      {row.waitsFor && !row.can.receive && !row.can.settle && !row.can.decide ? (
        <p className="text-sm">{copy.waitsFor[row.waitsFor]}</p>
      ) : null}
      {form ?? (
        <div className="flex flex-wrap gap-2 empty:hidden">
          {row.can.receive ? (
            <Button className={tall} disabled={busy} onClick={() => setOpen("arrive")}>
              {copy.receiveMove}
            </Button>
          ) : null}
          {row.can.settle ? (
            <Button className={tall} disabled={busy} onClick={() => setOpen("settle")}>
              {copy.settle}
            </Button>
          ) : null}
          {row.can.decide ? (
            <>
              <Button className={tall} disabled={busy} onClick={() => void step("approve")}>
                {copy.approveLoss}
              </Button>
              <Button variant="outline" className={tall} disabled={busy} onClick={() => setOpen("back")}>
                {copy.sendBack}
              </Button>
            </>
          ) : null}
          {row.can.takeBack ? (
            <Button variant="ghost" className={tall} disabled={busy} onClick={() => setOpen("undo")}>
              {copy.takeBack}
            </Button>
          ) : null}
        </div>
      )}
      <NoteLine note={note} />
    </Row>
  );
}

/** Each counted line that differs, as a short card so it also reads on a phone. The rest are only counted up. */
function CountLines({ locale, page, lines }: RowProps & { lines: StockCountLine[] }) {
  const { copy } = useStockSend(locale);
  const different = lines.filter((line) => line.countedQuantity !== line.appQuantity);
  const matched = lines.length - different.length;
  if (lines.length === 0) return null;
  if (different.length === 0) return <p className="text-sm">{copy.noDifference}</p>;
  return (
    <div className="text-sm">
      <ul className="bg-muted/40 rounded-md px-3">
        {different.map((line) => {
          const material = page.materials.find((one) => one.id === line.materialId);
          const gap = Math.round((line.countedQuantity - line.appQuantity) * 1000) / 1000;
          return (
            <li key={line.materialId} className="py-2 not-last:border-b">
              <p className="font-medium">
                <bdi>{material ? materialName(material, locale) : ""}</bdi>{" "}
                <bdi className="text-muted-foreground font-normal">({material?.unit})</bdi>
              </p>
              <dl className="flex flex-wrap gap-x-6 gap-y-1">
                <div className="flex gap-2">
                  <dt>{copy.appSaid}</dt>
                  <dd className="tabular-nums">{amount(line.appQuantity, locale)}</dd>
                </div>
                <div className="flex gap-2">
                  <dt>{copy.youCounted}</dt>
                  <dd className="tabular-nums">{amount(line.countedQuantity, locale)}</dd>
                </div>
                <div className="flex gap-2 font-semibold">
                  <dt>{copy.difference}</dt>
                  <dd className="tabular-nums">
                    <bdi dir="ltr">{gap > 0 ? `+${amount(gap, locale)}` : amount(gap, locale)}</bdi>
                  </dd>
                </div>
              </dl>
              {line.movedWhileCounting ? <p className="text-warning">{`\u25B2 ${copy.movedMeanwhile}`}</p> : null}
              {line.wasteWaiting > 0 ? (
                <p className="text-muted-foreground">
                  {put(copy.wasteTakenOff, { quantity: amount(line.wasteWaiting, locale) })}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
      {matched > 0 ? (
        <p className="text-muted-foreground mt-2">{put(copy.alsoMatched, { count: amount(matched, locale) })}</p>
      ) : null}
    </div>
  );
}

export function CountRow({ locale, page, row }: RowProps & { row: StockStocktake }) {
  const { copy, busy, note, open, setOpen, step } = useSteps<"again">(locale, {
    list: "stocktakes",
    id: row.id,
    version: row.recordVersion,
  });
  const names = row.leftOut
    .map((id) => page.materials.find((one) => one.id === id))
    .flatMap((material) => (material ? [materialName(material, locale)] : []));
  const approvers = joined([row.managerApprovedBy, row.directorApprovedBy], locale);
  return (
    <Row
      id={row.id}
      value=""
      badge={<StatusBadge status={COUNT_BADGE[row.state]}>{copy.countStates[row.state]}</StatusBadge>}
      title={<p className="font-medium">{put(copy.countName, { number: amount(row.number, locale) })}</p>}
    >
      <Lines
        lines={[
          row.countedBy &&
            put(row.countedAt ? copy.countedBy : copy.countStartedBy, {
              name: row.countedBy,
              when: when(row.countedAt ?? row.startedAt, locale),
            }),
          row.savedOnSiteAt && put(copy.savedOnSite, { when: when(row.savedOnSiteAt, locale) }),
          approvers !== "" && put(copy.approvedBy, { names: approvers }),
          names.length > 0 && put(copy.notCounted, { names: joined(names, locale) }),
          row.closedReason && put(copy.closedReason, { reason: row.closedReason }),
        ]}
      />
      <CountLines locale={locale} page={page} lines={row.lines} />
      {row.reason ? (
        <p className="text-sm font-medium" dir="auto">
          {row.reason}
        </p>
      ) : null}
      {row.waitsFor && !row.can.approve ? <p className="text-sm">{copy.waitsFor[row.waitsFor]}</p> : null}
      {row.can.explain ? (
        <ReasonStep
          label={copy.sendForApproval}
          question={copy.whyDifferent}
          busy={busy}
          onSend={(reason) => void step("explain", { reason })}
        />
      ) : null}
      {open === "again" ? (
        <ReasonStep
          label={copy.askAgain}
          question={copy.askAgainReason}
          busy={busy}
          cancel={copy.cancel}
          onSend={(reason) => void step("recount", { reason })}
          onCancel={() => setOpen(null)}
        />
      ) : (
        <div className="flex flex-wrap gap-2 empty:hidden">
          {row.can.approve ? (
            <Button className={tall} disabled={busy} onClick={() => void step("approve")}>
              {copy.approve}
            </Button>
          ) : null}
          {row.can.askAgain ? (
            <Button variant="outline" className={tall} disabled={busy} onClick={() => setOpen("again")}>
              {copy.askAgain}
            </Button>
          ) : null}
          {row.can.cancel && !row.can.count ? (
            <Button variant="outline" className={tall} disabled={busy} onClick={() => void step("cancel")}>
              {copy.stopCount}
            </Button>
          ) : null}
        </div>
      )}
      <NoteLine note={note} />
    </Row>
  );
}

export function WasteRow({ locale, page, row }: RowProps & { row: StockWaste }) {
  const { copy, busy, note, setNote, open, setOpen, step, send } = useSteps<"refuse" | "undo">(locale, {
    list: "waste",
    id: row.id,
    version: row.recordVersion,
  });
  const material = page.materials.find((one) => one.id === row.materialId);
  const approvers = joined([row.managerApprovedBy, row.directorApprovedBy], locale);

  async function addPhoto(file: File | undefined) {
    if (!file) return;
    if (file.size > PHOTO_LIMIT) return setNote({ tone: "bad", text: copy.wastePhotoHelp });
    const form = new FormData();
    form.set("file", file, file.name);
    await send(`/waste/${row.id}/photo`, "POST", form);
  }

  return (
    <Row
      id={row.id}
      value={`${amount(row.quantity, locale)} ${material?.unit ?? ""}`}
      badge={<StatusBadge status={WASTE_BADGE[row.state]}>{copy.wasteStates[row.state]}</StatusBadge>}
      title={
        <>
          <p className="font-medium">
            <bdi>{material ? materialName(material, locale) : ""}</bdi>
          </p>
          <p className="text-sm">
            {copy.wastePlaces[row.place]}
            {[row.itemCode, row.workArea].filter(Boolean).map((part) => (
              <span key={part}>
                {" · "}
                <bdi>{part}</bdi>
              </span>
            ))}
          </p>
        </>
      }
    >
      <p className="text-sm font-medium" dir="auto">
        {row.reason}
      </p>
      <Lines
        lines={[
          put(copy.wasteName, { number: amount(row.number, locale) }),
          row.recordedBy && put(copy.recordedBy, { name: row.recordedBy, when: when(row.recordedAt, locale) }),
          row.savedOnSiteAt && put(copy.savedOnSite, { when: when(row.savedOnSiteAt, locale) }),
          approvers !== "" && put(copy.approvedBy, { names: approvers }),
          row.closedReason && put(copy.closedReason, { reason: row.closedReason }),
        ]}
      />
      {row.state === "waiting" && !row.hasPhoto ? (
        <p className="text-warning text-sm font-medium">{`\u25B2 ${copy.noPhotoYet}`}</p>
      ) : row.waitsFor && !row.can.approve ? (
        <p className="text-sm">{copy.waitsFor[row.waitsFor]}</p>
      ) : null}
      {open ? (
        <ReasonStep
          label={open === "refuse" ? copy.refuse : copy.takeBack}
          help={open === "undo" ? copy.takeBackHelp : undefined}
          question={open === "refuse" ? copy.refuseReason : copy.reason}
          busy={busy}
          cancel={copy.cancel}
          onSend={(reason) => void step(open === "refuse" ? "refuse" : "take-back", { reason })}
          onCancel={() => setOpen(null)}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-2 empty:hidden">
          {row.can.approve ? (
            <Button className={tall} disabled={busy} onClick={() => void step("approve")}>
              {copy.approve}
            </Button>
          ) : null}
          {row.hasPhoto ? (
            <Button asChild variant="outline" className={tall}>
              <a href={`/api/company/stock/waste/${row.id}/photo`} target="_blank" rel="noopener">
                {copy.openWastePhoto}
              </a>
            </Button>
          ) : null}
          {row.can.photo ? (
            <label className="hover:bg-muted has-focus-visible:ring-ring/50 inline-flex min-h-11 cursor-pointer items-center rounded-lg border px-4 text-sm font-medium has-focus-visible:ring-3">
              {copy.addPhoto}
              <input
                type="file"
                accept={WASTE_PHOTO_TYPES}
                className="sr-only"
                disabled={busy}
                onChange={(e) => void addPhoto(e.target.files?.[0])}
              />
            </label>
          ) : null}
          {row.can.refuse ? (
            <Button variant="outline" className={tall} disabled={busy} onClick={() => setOpen("refuse")}>
              {copy.refuse}
            </Button>
          ) : null}
          {row.can.takeBack ? (
            <Button variant="ghost" className={tall} disabled={busy} onClick={() => setOpen("undo")}>
              {copy.takeBack}
            </Button>
          ) : null}
        </div>
      )}
      <NoteLine note={note} />
    </Row>
  );
}
