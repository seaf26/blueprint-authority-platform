"use client";

import { useCallback, useEffect, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import { interpolate } from "@/lib/i18n/dashboard-locale";
import { formatMoneyMinor } from "@/lib/i18n/money.mjs";
import type { IpcPaymentPosition } from "@/server/auth/dashboard-data.mjs";
import { SiteEvidencePreview } from "@/app/(main)/dashboard/site/site-evidence-preview";
import { IpcPaymentInstallmentForm } from "./ipc-payment-installment-form";
import { IpcApprovedPayableForm } from "./ipc-approved-payable-form";
import { clearPaymentCommandId, stablePaymentCommandId } from "./ipc-payment-command";

type Result = { status: string; position?: IpcPaymentPosition };

/** A calendar date (UTC) such as 2026-12-31, shown in the account language. */
function formatDueDate(value: string, locale: DashboardLocale): string {
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "medium", timeZone: "UTC" }).format(date);
}

export function IpcPaymentPositionView({ contractId, ipcVersionId, locale, timeZone, canSetApprovedPayable = false, contractCurrency = null }: {
  contractId: string;
  ipcVersionId: string;
  locale: DashboardLocale;
  timeZone: string;
  canSetApprovedPayable?: boolean;
  contractCurrency?: string | null;
}) {
  const copy = dashboardMessages[locale].workspace.payments.paymentHistory;
  const payableEvidenceLabel = copy.payableEvidence;
  const previewCopy = dashboardMessages[locale].siteInspection;
  const [result, setResult] = useState<Result>({ status: "loading" });
  const [workingEvent, setWorkingEvent] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [dueDate, setDueDate] = useState<string | null>(null);

  const refreshPosition = useCallback(async (active: () => boolean) => {
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/ipc-versions/${encodeURIComponent(ipcVersionId)}/payment-position`, { cache: "no-store" });
      const body = await response.json().catch(() => null) as Result | null;
      if (!active()) return;
      if ([401, 403, 404].includes(response.status)) setResult({ status: "inaccessible" });
      else if (!response.ok || body?.status !== "ready" || !body.position) setResult({ status: "unavailable" });
      else setResult(body);
    } catch { if (active()) setResult({ status: "unavailable" }); }
  }, [contractId, ipcVersionId]);

  async function confirmReceipt(paymentEventId: string) {
    const csrf = typeof document === "undefined" ? null : document.cookie.match(/(?:^|;\s*)blueprint-csrf=([^;]+)/)?.[1] ?? null;
    if (!csrf || !result.position) { setMessage(copy.receiptFailed); return; }
    const commandFacts = {
      businessVersion: result.position.ipcVersionRef.businessVersion,
      expectedConcurrencyVersion: result.position.recordVersion,
      paymentEventId,
    };
    const fingerprint = JSON.stringify(commandFacts);
    const scope = `payment-receipt:${contractId}:${ipcVersionId}:${paymentEventId}`;
    const commandId = await stablePaymentCommandId(scope, fingerprint);
    if (!commandId) { setMessage(copy.receiptFailed); return; }
    setWorkingEvent(paymentEventId);
    setMessage("");
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/ipc-versions/${encodeURIComponent(ipcVersionId)}/payment-position`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ ...commandFacts, commandId }),
      });
      const body = await response.json().catch(() => null) as { status?: string; receipt?: { receivedAt?: unknown } } | null;
      if (!response.ok || !["confirmed", "replayed"].includes(body?.status ?? "") || typeof body?.receipt?.receivedAt !== "string") {
        setMessage(response.status === 403 ? copy.receiptDenied : response.status === 409 ? copy.receiptConflict : copy.receiptFailed);
        return;
      }
      const receivedAt = body.receipt.receivedAt;
      await clearPaymentCommandId(scope, fingerprint);
      setResult((current) => current.position ? { status: "ready", position: {
        ...current.position,
        installments: current.position.installments.map((installment) => installment.eventId === paymentEventId ? { ...installment, receiptReceivedAt: receivedAt } : installment),
      } } : current);
      setMessage(copy.receiptSuccess);
    } catch {
      setMessage(copy.receiptFailed);
    } finally {
      setWorkingEvent(null);
    }
  }

  useEffect(() => {
    let active = true;
    if (!UUID.test(contractId) || !UUID.test(ipcVersionId)) {
      setResult({ status: "inaccessible" });
      return () => { active = false; };
    }
    void refreshPosition(() => active);
    void (async () => {
      try {
        const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/ipc-versions/${encodeURIComponent(ipcVersionId)}/payment-due-date`, { cache: "no-store", credentials: "same-origin" });
        const body = (await response.json().catch(() => null)) as { data?: { payment_due_date?: unknown } } | null;
        const value = body?.data?.payment_due_date;
        if (active && response.ok && typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) setDueDate(value);
      } catch { /* the due date is an extra; the position stays usable without it */ }
    })();
    const onRefresh = (event: Event) => {
      const detail = (event as CustomEvent<{ ipcVersionId?: string }>).detail;
      if (detail?.ipcVersionId === ipcVersionId) void refreshPosition(() => active);
    };
    window.addEventListener("ipc-payment-position:refresh", onRefresh);
    return () => { active = false; window.removeEventListener("ipc-payment-position:refresh", onRefresh); };
  }, [contractId, ipcVersionId, refreshPosition]);

  if (result.status === "loading") return <p role="status" className="text-sm text-muted-foreground">{copy.positionLoading}</p>;
  if (result.status === "inaccessible") return <p role="status" className="text-sm text-muted-foreground">{copy.positionDenied}</p>;
  if (result.status !== "ready" || !result.position) return <p role="status" className="text-sm text-muted-foreground">{copy.positionUnavailable}</p>;

  const position = result.position;
  // Amounts arrive as exact minor units; show them in the currency's main unit (EGP 142,500.00).
  const formatMinor = (value: number | null, currency: string | null) => formatMoneyMinor(value, currency, locale);
  const statusLabel = position.paymentStatus === "Paid" ? copy.statusPaid : position.paymentStatus === "PartiallyPaid" ? copy.statusPartiallyPaid : copy.statusUnpaid;

  return (
    <>
    <Card className="mt-4">
      <CardHeader>
        <CardTitle className="text-base">{copy.positionTitle}</CardTitle>
        <CardDescription>{copy.positionStatus}: {statusLabel} · {copy.version} <bdi dir="ltr">{position.ipcVersionRef.businessVersion}</bdi></CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {position.paymentAvailability.status === "Unavailable" ? <Alert><AlertDescription>{copy.paymentUnavailable}: {position.paymentAvailability.missingSource}</AlertDescription></Alert> : null}
        <dl className="grid gap-2 sm:grid-cols-3">
          <div><dt className="text-muted-foreground">{copy.approvedPayable}</dt><dd><bdi dir="ltr">{formatMinor(position.approvedPayableMinor, position.currency)}</bdi></dd></div>
          <div><dt className="text-muted-foreground">{copy.verifiedPaid}</dt><dd><bdi dir="ltr">{formatMinor(position.verifiedPaidMinor, position.currency)}</bdi></dd></div>
          <div><dt className="text-muted-foreground">{copy.balanceDue}</dt><dd><bdi dir="ltr">{formatMinor(position.balanceDueMinor, position.currency)}</bdi></dd></div>
        </dl>
        <p className="text-xs text-muted-foreground">{dueDate ? <>{copy.dueDate}: <bdi dir="ltr">{formatDueDate(dueDate, locale)}</bdi></> : copy.dueDateUnavailable}</p>
        {position.installments.length === 0 ? <p className="text-muted-foreground">{copy.noInstallments}</p> : (
          <ul className="space-y-2">
            {position.installments.map((installment) => <li key={installment.installmentRef.recordId} className="rounded-md border p-3">
              <div className="flex flex-wrap justify-between gap-2"><bdi dir="ltr">{formatMinor(installment.amountMinor, installment.currency)}</bdi><span>{installment.receiptReceivedAt ? copy.receiptConfirmed : copy.receiptPending}</span></div>
              <p className="mt-1 text-xs text-muted-foreground">{copy.transferReference}: <bdi dir="auto">{installment.transferReference}</bdi></p>
              <p className="mt-1 text-xs text-muted-foreground">{copy.transferredAt}: <time dateTime={installment.transferredAt} dir="auto">{formatProjectDateTime(installment.transferredAt, locale, timeZone)}</time> · {copy.verifiedAt}: <time dateTime={installment.verifiedAt} dir="auto">{formatProjectDateTime(installment.verifiedAt, locale, timeZone)}</time></p>
              <p className="mt-1 text-xs text-muted-foreground">{copy.evidenceCount}: {new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US").format(installment.evidenceFileVersionIds.length)}</p>
              <div className="mt-2 grid gap-2">
                {installment.evidenceFileVersionIds.map((fileVersionId, index) => <SiteEvidencePreview
                  key={fileVersionId}
                  closeLabel={previewCopy.closePreview}
                  downloadLabel={previewCopy.openOrDownloadFile}
                  failedLabel={previewCopy.previewFailed}
                  href={`/api/contracts/${encodeURIComponent(contractId)}/ipc-versions/${encodeURIComponent(ipcVersionId)}/evidence/payment-transfer/${encodeURIComponent(fileVersionId)}/content`}
                  label={interpolate(previewCopy.evidenceFor, { number: new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(index + 1) })}
                  loadingLabel={previewCopy.previewLoading}
                  previewLabel={previewCopy.previewFile}
                  unsupportedLabel={previewCopy.previewUnsupported}
                />)}
              </div>
              {installment.canConfirmReceipt && !installment.receiptReceivedAt ? <Button type="button" variant="outline" size="sm" className="mt-2" disabled={workingEvent !== null} onClick={() => void confirmReceipt(installment.eventId)}>{workingEvent === installment.eventId ? copy.working : copy.confirmReceipt}</Button> : null}
            </li>)}
          </ul>
        )}
        {position.approvedPayableEvidenceFileVersionId ? <SiteEvidencePreview
          closeLabel={previewCopy.closePreview}
          downloadLabel={previewCopy.openOrDownloadFile}
          failedLabel={previewCopy.previewFailed}
          href={`/api/contracts/${encodeURIComponent(contractId)}/ipc-versions/${encodeURIComponent(ipcVersionId)}/evidence/approved-payable/${encodeURIComponent(position.approvedPayableEvidenceFileVersionId)}/content`}
          label={payableEvidenceLabel}
          loadingLabel={previewCopy.previewLoading}
          previewLabel={previewCopy.previewFile}
          unsupportedLabel={previewCopy.previewUnsupported}
        /> : null}
        {canSetApprovedPayable && position.paymentAvailability.status === "Unavailable" && position.approvedPayableMinor === null && position.installments.length === 0
          ? <IpcApprovedPayableForm contractId={contractId} ipcVersionId={ipcVersionId} locale={locale} position={position} defaultCurrency={contractCurrency} />
          : null}
        {message ? <p role="status" className="text-sm">{message}</p> : null}
      </CardContent>
    </Card>
    {position.canVerifyInstallment ? <IpcPaymentInstallmentForm contractId={contractId} ipcVersionId={ipcVersionId} locale={locale} position={position} /> : null}
    </>
  );
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
