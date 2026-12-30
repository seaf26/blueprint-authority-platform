"use client";

import { useEffect, useRef, useState } from "react";

import Link from "next/link";

import { PageHeader } from "@/components/app/page-header";
import { StatusBadge, type StatusKey } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";
import { formatProjectDate, formatProjectDateTime } from "@/lib/i18n/project-date";
import {
  isMaterialRequestBoard,
  type MaterialRequest,
  type MaterialRequestBoard,
  materialRequestError,
  materialRequestsCopy,
  quantityText,
  type RequestStatus,
  requestLabel,
} from "@/lib/purchasing/material-requests";
import { sendPurchasing } from "@/lib/purchasing/send";

import { BoqLinks } from "./boq-links";
import { type MaterialRequestContent, MaterialRequestForm } from "./material-request-form";

const FILTERS = ["waiting", "approved", "sent-back", "cancelled", "all"] as const;
type Filter = (typeof FILTERS)[number];

const TONES: Record<RequestStatus, StatusKey> = {
  "waiting-manager": "pending",
  "waiting-director": "pending",
  approved: "approved",
  "sent-back": "at-risk",
  cancelled: "rejected",
};

const inFilter = (request: MaterialRequest, filter: Filter) =>
  filter === "all" || (filter === "waiting" ? request.status.startsWith("waiting-") : request.status === filter);

export function MaterialRequestsWorkspace({
  locale,
  projectId,
  contractId,
  initial,
}: {
  locale: DashboardLocale;
  projectId: string;
  contractId: string;
  initial: MaterialRequestBoard;
}) {
  const copy = materialRequestsCopy[locale];
  const [board, setBoard] = useState(initial);
  const [filter, setFilter] = useState<Filter>("waiting");
  const [writing, setWriting] = useState<"new" | string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const requestId = useRef(crypto.randomUUID());
  const notice = useRef<HTMLDivElement>(null);
  const base = `/api/contracts/${encodeURIComponent(contractId)}/material-requests`;

  // The answer shows above the list: bring it into view when the button pressed was far below it.
  useEffect(() => {
    if (done || error) notice.current?.scrollIntoView({ block: "center" });
  }, [done, error]);

  async function reload() {
    const response = await fetch(base, { cache: "no-store" }).catch(() => null);
    const body = (await response?.json().catch(() => null)) as { data?: unknown } | null;
    if (response?.ok && isMaterialRequestBoard(body?.data)) setBoard(body.data);
  }

  /** Sends one change; the answer is the whole board, so the page always shows what the server holds. */
  async function change(url: string, method: "POST" | "PUT", body: unknown) {
    setBusy(true);
    setError(null);
    setDone(null);
    const result = await sendPurchasing<MaterialRequestBoard & { requestId?: string }>(url, method, body);
    if (result.ok) setBoard(result.data);
    else {
      setError(materialRequestError(result.status, result.code, copy));
      if (result.status === 409) await reload();
    }
    setBusy(false);
    return result;
  }

  async function sendNew(content: MaterialRequestContent) {
    const result = await change(base, "POST", { ...content, requestId: requestId.current });
    if (result.ok) {
      const sent = result.data.requests.find((request) => request.id === result.data.requestId);
      requestId.current = crypto.randomUUID();
      setWriting(null);
      setFilter("waiting");
      setDone(interpolate(copy.form.sent, { number: sent ? requestLabel(sent.number) : "" }));
    } else if (result.status === 409) {
      requestId.current = crypto.randomUUID();
      setError(copy.form.alreadySent);
    }
  }

  async function sendAgain(request: MaterialRequest, content: MaterialRequestContent) {
    const result = await change(`${base}/${request.id}`, "PUT", { ...content, recordVersion: request.recordVersion });
    if (!result.ok) return;
    setWriting(null);
    setFilter("waiting");
    setDone(interpolate(copy.form.sent, { number: requestLabel(request.number) }));
  }

  function openForm(which: "new" | string | null) {
    setWriting(which);
    setError(null);
    setDone(null);
  }

  // What waits for this person comes first; the rest keep the server's order.
  const shown = board.requests
    .filter((request) => inFilter(request, filter))
    .sort((a, b) => Number(b.canDecide) - Number(a.canDecide));

  return (
    <div className="flex flex-col gap-6" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <PageHeader
        locale={locale}
        title={copy.pageTitle}
        description={`${copy.intro} ${copy.privateNote}`}
        actions={
          <div className="flex flex-wrap gap-2">
            {board.canOpenPurchasing ? (
              <>
                <Button asChild variant="outline">
                  <Link href={`/dashboard/site/price-requests?${new URLSearchParams({ projectId, contractId })}`}>
                    {copy.openPrices}
                  </Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href="/dashboard/company/purchasing">{copy.openPurchasing}</Link>
                </Button>
              </>
            ) : null}
            {board.canAsk && writing !== "new" ? (
              <Button type="button" onClick={() => openForm("new")}>
                {copy.ask}
              </Button>
            ) : null}
          </div>
        }
      />
      <div ref={notice} className="empty:hidden">
        {done ? (
          <p role="status" className="text-success text-sm font-medium">
            {done}
          </p>
        ) : null}
        {error && writing === null ? (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        ) : null}
      </div>
      {writing === "new" ? (
        <MaterialRequestForm
          locale={locale}
          workItems={board.workItems}
          today={board.today}
          managerAsks={board.canLink}
          busy={busy}
          error={error}
          onSend={(content) => void sendNew(content)}
          onClose={() => openForm(null)}
        />
      ) : null}

      <fieldset className="flex flex-wrap gap-2 border-0 p-0" aria-label={copy.pageTitle}>
        {FILTERS.map((key) => (
          <Button
            key={key}
            type="button"
            size="sm"
            variant={filter === key ? "default" : "outline"}
            aria-pressed={filter === key}
            onClick={() => setFilter(key)}
          >
            {`${copy.filter[key]} · ${quantityText(String(board.requests.filter((request) => inFilter(request, key)).length), locale)}`}
          </Button>
        ))}
      </fieldset>

      {shown.length === 0 ? <p className="text-muted-foreground text-sm">{copy.empty[filter]}</p> : null}
      <ul className="flex flex-col gap-4">
        {shown.map((request) => (
          <li key={request.id}>
            {writing === request.id ? (
              <MaterialRequestForm
                locale={locale}
                workItems={board.workItems}
                today={board.today}
                managerAsks={board.canLink}
                request={request}
                busy={busy}
                error={error}
                onSend={(content) => void sendAgain(request, content)}
                onClose={() => openForm(null)}
              />
            ) : (
              <RequestCard
                locale={locale}
                timeZone={board.timeZone}
                request={request}
                busy={busy}
                onChange={() => openForm(request.id)}
                onDecide={async (decision, note) =>
                  (
                    await change(`${base}/${request.id}/decide`, "POST", {
                      decision,
                      note,
                      recordVersion: request.recordVersion,
                    })
                  ).ok
                }
                onCancel={async (note) =>
                  (await change(`${base}/${request.id}/cancel`, "POST", { note, recordVersion: request.recordVersion }))
                    .ok
                }
              />
            )}
          </li>
        ))}
      </ul>

      {board.canLink ? (
        <BoqLinks
          locale={locale}
          base={base}
          workItems={board.workItems}
          onSaved={(next) => {
            setBoard(next);
            setError(null);
          }}
        />
      ) : null}
    </div>
  );
}

type Step = "approve" | "send-back" | "cancel";

function RequestCard({
  locale,
  timeZone,
  request,
  busy,
  onChange,
  onDecide,
  onCancel,
}: {
  locale: DashboardLocale;
  timeZone: string;
  request: MaterialRequest;
  busy: boolean;
  onChange: () => void;
  onDecide: (decision: "approve" | "send-back", note: string | null) => Promise<boolean>;
  onCancel: (note: string | null) => Promise<boolean>;
}) {
  const copy = materialRequestsCopy[locale];
  const [step, setStep] = useState<Step | null>(null);
  const [note, setNote] = useState("");
  const day = (value: string) => formatProjectDate(`${value}T12:00:00Z`, locale, "UTC");
  const time = (value: string) => formatProjectDateTime(value, locale, timeZone);
  const number = requestLabel(request.number);
  const noteNeeded = step === "send-back" || (step === "cancel" && request.status === "approved");

  const noteLabels: Record<Step, string> = {
    approve: copy.noteApprove,
    "send-back": copy.noteBack,
    cancel: request.status === "approved" ? copy.cancelReason : copy.cancelNote,
  };
  const confirmLabels: Record<Step, string> = {
    approve: copy.confirmApprove,
    "send-back": copy.confirmBack,
    cancel: copy.confirmCancel,
  };

  async function confirm() {
    if (!step) return;
    const text = note.trim() || null;
    const ok = step === "cancel" ? await onCancel(text) : await onDecide(step, text);
    if (!ok) return;
    setStep(null);
    setNote("");
  }

  function open(next: Step) {
    setStep(next);
    setNote("");
  }

  return (
    <article className="grid gap-4 rounded-lg border p-4 sm:p-5" aria-labelledby={`request-${request.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 gap-1">
          <h2 id={`request-${request.id}`} className="font-semibold">
            <bdi dir="ltr">{number}</bdi>
            {" · "}
            <bdi dir="ltr">{request.itemCode}</bdi> <bdi dir="auto">{oneLanguage(request.itemDescription, locale)}</bdi>
          </h2>
          <p className="text-sm">
            {interpolate(copy.neededOn, { date: day(request.neededBy) })}
            {" · "}
            <bdi dir="auto">{request.place}</bdi>
          </p>
          <p className="text-muted-foreground text-sm">
            {interpolate(copy.askedBy, { name: request.requestedBy, date: time(request.submittedAt) })}
            {request.round > 1
              ? ` · ${interpolate(copy.round, { n: quantityText(String(request.round), locale) })}`
              : ""}
          </p>
          {request.savedOnPhoneAt ? (
            <p className="text-muted-foreground text-sm">
              {interpolate(copy.savedOnPhone, { saved: time(request.savedOnPhoneAt) })}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {request.overNeed ? <StatusBadge status="at-risk">{copy.above}</StatusBadge> : null}
          <StatusBadge status={TONES[request.status]}>{copy.status[request.status]}</StatusBadge>
        </div>
      </div>

      <RequestLines locale={locale} request={request} />

      <div className="grid gap-1 text-sm">
        {request.overNeed ? (
          <p>
            <span className="font-medium">{copy.form.reason}: </span>
            {request.overNeedReason ? <bdi dir="auto">{request.overNeedReason}</bdi> : copy.noReason}
          </p>
        ) : null}
        {request.note ? (
          <p className="whitespace-pre-line">
            <bdi dir="auto">{request.note}</bdi>
          </p>
        ) : null}
        {request.status !== "cancelled" ? (
          <p className={request.consultantApproval === "approved" ? "text-muted-foreground" : "font-medium"}>
            {copy.approval[request.consultantApproval]}
          </p>
        ) : null}
        {request.decisionNote ? (
          <p>
            <span className="font-medium">
              <bdi dir="auto">{request.decidedBy}</bdi>:{" "}
            </span>
            <bdi dir="auto">{request.decisionNote}</bdi>
          </p>
        ) : null}
        <WaitingLine locale={locale} request={request} />
      </div>

      {step ? (
        <div className="grid gap-3 border-t pt-4">
          <div className="grid gap-2">
            <Label htmlFor={`note-${request.id}`}>{noteLabels[step]}</Label>
            <Textarea
              id={`note-${request.id}`}
              dir="auto"
              maxLength={1000}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={busy || (noteNeeded && !note.trim())} onClick={() => void confirm()}>
              {busy ? copy.saving : confirmLabels[step]}
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setStep(null)}>
              {copy.keep}
            </Button>
          </div>
        </div>
      ) : request.canDecide || request.canResend || request.canCancel ? (
        <div className="flex flex-wrap gap-2 border-t pt-4">
          {request.canDecide ? (
            <>
              <Button type="button" onClick={() => open("approve")}>
                {copy.approve}
              </Button>
              <Button type="button" variant="outline" onClick={() => open("send-back")}>
                {copy.sendBack}
              </Button>
            </>
          ) : null}
          {request.canResend ? (
            <Button type="button" onClick={onChange}>
              {copy.change}
            </Button>
          ) : null}
          {request.canCancel ? (
            <Button type="button" variant="ghost" onClick={() => open("cancel")}>
              {copy.cancelRequest}
            </Button>
          ) : null}
        </div>
      ) : null}

      <details className="text-sm">
        <summary className="text-muted-foreground w-fit cursor-pointer">{copy.history}</summary>
        <ol className="mt-2 grid gap-2">
          {request.history.map((event) => (
            <li key={`${event.at}-${event.action}`}>
              {copy.actions[event.action]} · <bdi dir="auto">{event.by}</bdi> · {time(event.at)}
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

/** Who must act now, or why nobody can. */
function WaitingLine({ locale, request }: { locale: DashboardLocale; request: MaterialRequest }) {
  const copy = materialRequestsCopy[locale];
  if (!request.approverJob) return null;
  if (request.canDecide) return <p className="font-semibold">{copy.forYou}</p>;
  if (request.approvers.length === 0)
    return (
      <p className="text-destructive" role="note">
        {copy.nobody[request.approverJob]}
      </p>
    );
  return (
    <p className="text-muted-foreground">
      {interpolate(copy.waitingOn, { names: request.approvers.join(locale === "ar" ? "، " : ", ") })}
    </p>
  );
}

function RequestLines({ locale, request }: { locale: DashboardLocale; request: MaterialRequest }) {
  const copy = materialRequestsCopy[locale];
  const day = (value: string) => formatProjectDate(`${value}T12:00:00Z`, locale, "UTC");
  const amount = (quantity: string, unit: string) => (
    <>
      {quantityText(quantity, locale)} <bdi dir="auto">{unit}</bdi>
    </>
  );
  return (
    <table className="w-full text-sm">
      <thead className="text-muted-foreground max-sm:sr-only">
        <tr className="border-b *:py-2 *:pe-3 *:text-start *:font-medium">
          <th scope="col">{copy.columns.material}</th>
          <th scope="col">{copy.columns.asked}</th>
          <th scope="col">{copy.columns.before}</th>
          <th scope="col">{copy.columns.need}</th>
        </tr>
      </thead>
      <tbody>
        {request.lines.map((line, index) => (
          // On a phone each material is a small block with its numbers named, so nothing scrolls sideways.
          <tr
            // biome-ignore lint/suspicious/noArrayIndexKey: lines have no id and never reorder.
            key={index}
            className="border-b last:border-0 max-sm:grid max-sm:gap-1 max-sm:py-3 sm:*:py-2 sm:*:pe-3 sm:*:align-top"
          >
            <td className="font-medium">
              <bdi dir="auto">{line.material}</bdi>
              {line.detail ? (
                <span className="text-muted-foreground font-normal">
                  {" · "}
                  <bdi dir="auto">{line.detail}</bdi>
                </span>
              ) : null}
              {line.listed === false ? (
                <span className="text-muted-foreground block font-normal">{copy.notListed}</span>
              ) : null}
              {line.buying ? (
                <span className="block font-normal">
                  {interpolate(copy.buying[line.buying.state], {
                    date: day(line.buying.arrivesBy ?? request.neededBy),
                  })}
                </span>
              ) : null}
            </td>
            <td className="tabular-nums">
              <span className="text-muted-foreground sm:hidden">{copy.columns.asked}: </span>
              {amount(line.quantity, line.unit)}
            </td>
            <td className="tabular-nums">
              <span className="text-muted-foreground sm:hidden">{copy.columns.before}: </span>
              {amount(line.askedBefore, line.unit)}
            </td>
            <td className="tabular-nums">
              <span className="text-muted-foreground sm:hidden">{copy.columns.need}: </span>
              {line.need === null ? copy.notKnown : amount(line.need, line.unit)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
