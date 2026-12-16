"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { parseMoneyToMinor } from "@/lib/i18n/money.mjs";
import type { IpcPaymentPosition } from "@/server/auth/dashboard-data.mjs";
import { SiteEvidencePreview } from "@/app/(main)/dashboard/site/site-evidence-preview";

import { clearPaymentCommandId, clearPaymentEvidenceVersion, fileContentFingerprint, paymentCsrfToken, readPaymentEvidenceVersion, stablePaymentCommandId, storePaymentEvidenceVersion } from "./ipc-payment-command";

import { FileDropInput } from "@/components/file-drop-input";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TRANSFER_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/;
const MAX_FILE_BYTES = 20 * 1024 * 1024;
type UploadResult = { status?: string; fileVersionId?: string };

export function IpcPaymentInstallmentForm({ contractId, ipcVersionId, locale, position }: {
  contractId: string;
  ipcVersionId: string;
  locale: DashboardLocale;
  position: IpcPaymentPosition;
}) {
  const copy = dashboardMessages[locale].workspace.payments.paymentHistory;
  const previewCopy = dashboardMessages[locale].siteInspection;
  const [amountMinor, setAmountMinor] = useState("");
  const [currency, setCurrency] = useState("");
  const [transferReference, setTransferReference] = useState("");
  const [transferredAt, setTransferredAt] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [fileInputVersion, setFileInputVersion] = useState(0);
  const [fileVersionIds, setFileVersionIds] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<"upload" | "record" | null>(null);
  const [message, setMessage] = useState("");
  const [messageState, setMessageState] = useState<"status" | "error">("status");

  const fileKey = async (file: File, index: number) => `${index}:${await fileContentFingerprint(file)}`;
  const setError = (value: string) => { setMessage(value); setMessageState("error"); };

  async function uploadEvidence(): Promise<string[] | null> {
    const csrf = paymentCsrfToken();
    if (!csrf) { setError(copy.installmentUnavailable); return null; }
    const next = { ...fileVersionIds };
    for (const [index, file] of files.entries()) {
      const key = await fileKey(file, index);
      if (next[key]) continue;
      if (!file.size || file.size > MAX_FILE_BYTES || !/\.(pdf|jpe?g|png)$/i.test(file.name)) { setError(copy.installmentInvalid); return null; }
      const fileIdempotencyFingerprint = JSON.stringify({
        contractId, ipcVersionId, businessVersion: position.ipcVersionRef.businessVersion,
        expectedConcurrencyVersion: position.recordVersion, fileIndex: index, file: await fileContentFingerprint(file),
      });
      const commandId = await stablePaymentCommandId(`transfer-evidence:${ipcVersionId}`, fileIdempotencyFingerprint);
      if (!commandId) { setError(copy.evidenceUploadFailed); return null; }
      const form = new FormData();
      form.set("businessVersion", String(position.ipcVersionRef.businessVersion));
      form.set("expectedConcurrencyVersion", String(position.recordVersion));
      form.set("file", file, file.name);
      try {
        const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/ipc-versions/${encodeURIComponent(ipcVersionId)}/evidence/payment-transfer`, {
          method: "POST", credentials: "same-origin", headers: { "X-CSRF-Token": csrf, "Idempotency-Key": commandId }, body: form,
        });
        const body = await response.json().catch(() => null) as UploadResult | null;
        if ([401, 403, 404].includes(response.status)) { setError(copy.installmentDenied); return null; }
        if (response.status === 409) { setError(copy.installmentConflict); return null; }
        if (!response.ok || !body || !UUID.test(body.fileVersionId ?? "") || !["uploaded", "replayed"].includes(body.status ?? "")) { setError(copy.evidenceUploadFailed); return null; }
        next[key] = body.fileVersionId!;
        await storePaymentEvidenceVersion(`transfer-evidence:${ipcVersionId}`, fileIdempotencyFingerprint, body.fileVersionId!);
        await clearPaymentCommandId(`transfer-evidence:${ipcVersionId}`, fileIdempotencyFingerprint);
        setFileVersionIds({ ...next });
      } catch { setError(copy.evidenceUploadFailed); return null; }
    }
    return (await Promise.all(files.map(async (file, index) => next[await fileKey(file, index)]))).filter((id): id is string => Boolean(id));
  }

  async function submit() {
    const normalizedCurrency = currency.trim().toUpperCase();
    // Typed in the currency's main unit (EGP 142,500.00); the API keeps exact minor units.
    const amount = parseMoneyToMinor(amountMinor, normalizedCurrency);
    const reference = transferReference.trim();
    const isoTransferDate = transferredAt.trim();
    if (amount === null || amount > 99999999999999 ||
        !/^[A-Z]{3}$/.test(normalizedCurrency) || !/^[A-Za-z0-9][A-Za-z0-9._:/-]{2,127}$/.test(reference) ||
        !TRANSFER_DATE.test(isoTransferDate) || !Number.isFinite(Date.parse(isoTransferDate)) || files.length < 1 || files.length > 10) {
      setError(copy.installmentInvalid); return;
    }
    if (position.currency !== normalizedCurrency || position.balanceDueMinor === null || amount > position.balanceDueMinor) {
      setError(copy.installmentConflict); return;
    }
    setBusy("record"); setMessage("");
    let evidenceIds: string[] | null;
    try { evidenceIds = await uploadEvidence(); }
    catch { setError(copy.evidenceUploadFailed); setBusy(null); return; }
    if (!evidenceIds || evidenceIds.length !== files.length) { setBusy(null); return; }
    const facts = {
      contractId, ipcVersionId, businessVersion: position.ipcVersionRef.businessVersion,
      expectedConcurrencyVersion: position.recordVersion, transferReference: reference,
      amountMinor: amount, currency: normalizedCurrency, transferredAt: isoTransferDate, evidenceFileVersionIds: evidenceIds,
    };
    const fingerprint = JSON.stringify(facts);
    const commandId = await stablePaymentCommandId(`installment:${ipcVersionId}`, fingerprint);
    const verifiedTransferId = await stablePaymentCommandId(`transfer-id:${ipcVersionId}`, fingerprint);
    if (!commandId || !verifiedTransferId) { setError(copy.installmentUnavailable); setBusy(null); return; }
    const csrf = paymentCsrfToken();
    if (!csrf) { setError(copy.installmentUnavailable); setBusy(null); return; }
    const command = {
      commandId, commandType: "ipc.payment-record",
      target: { recordType: "ipc-version", recordId: ipcVersionId, businessVersion: position.ipcVersionRef.businessVersion },
      businessVersion: { recordType: "ipc-version", recordId: ipcVersionId, businessVersion: position.ipcVersionRef.businessVersion },
      expectedConcurrencyVersion: position.recordVersion,
      retryKey: `ipc-payment:${commandId}`,
      transferReference: reference, verifiedTransferId, amountMinor: amount, currency: normalizedCurrency,
      transferredAt: isoTransferDate, evidenceFileVersionIds: evidenceIds,
    };
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/ipc-versions/${encodeURIComponent(ipcVersionId)}/commands/record-verified-payment`, {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, "Idempotency-Key": commandId },
        body: JSON.stringify({ command }),
      });
      const body = await response.json().catch(() => null) as { status?: string } | null;
      if ([401, 403, 404].includes(response.status)) setError(copy.installmentDenied);
      else if (response.status === 409) setError(copy.installmentConflict);
      else if (!response.ok || !["recorded", "replayed"].includes(body?.status ?? "")) setError(copy.installmentUnavailable);
      else {
        await clearPaymentCommandId(`installment:${ipcVersionId}`, fingerprint);
        await clearPaymentCommandId(`transfer-id:${ipcVersionId}`, fingerprint);
        for (const [index, file] of files.entries()) {
          const evidenceFingerprint = JSON.stringify({ contractId, ipcVersionId, businessVersion: position.ipcVersionRef.businessVersion, expectedConcurrencyVersion: position.recordVersion, fileIndex: index, file: await fileContentFingerprint(file) });
          await clearPaymentEvidenceVersion(`transfer-evidence:${ipcVersionId}`, evidenceFingerprint);
        }
        setMessage(copy.installmentRecorded); setMessageState("status");
        setAmountMinor(""); setCurrency(""); setTransferReference(""); setTransferredAt(""); setFiles([]); setFileVersionIds({}); setFileInputVersion((value) => value + 1);
        window.dispatchEvent(new CustomEvent("ipc-payment-position:refresh", { detail: { ipcVersionId } }));
        window.dispatchEvent(new CustomEvent("payment-ipc-status-history:refresh"));
      }
    } catch { setError(copy.installmentUnavailable); }
    finally { setBusy(null); }
  }

  if (position.paymentAvailability.status !== "Available" || position.balanceDueMinor === null || position.balanceDueMinor <= 0) return null;
  return (
    <Card className="mt-4" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <CardHeader>
        <CardTitle className="text-base">{copy.financeEntryTitle}</CardTitle>
        <CardDescription>{copy.financeEntryDescription}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2"><Label htmlFor={`installment-amount-${ipcVersionId}`}>{copy.amountMinorInput}</Label><Input id={`installment-amount-${ipcVersionId}`} inputMode="decimal" dir="ltr" value={amountMinor} onChange={(event) => setAmountMinor(event.target.value)} /></div>
        <div className="space-y-2"><Label htmlFor={`installment-currency-${ipcVersionId}`}>{copy.transferCurrency}</Label><Input id={`installment-currency-${ipcVersionId}`} dir="ltr" maxLength={3} value={currency} onChange={(event) => setCurrency(event.target.value.toUpperCase())} /></div>
        <div className="space-y-2"><Label htmlFor={`installment-reference-${ipcVersionId}`}>{copy.transferReferenceInput}</Label><Input id={`installment-reference-${ipcVersionId}`} dir="ltr" maxLength={128} value={transferReference} onChange={(event) => setTransferReference(event.target.value)} /></div>
        <div className="space-y-2"><Label htmlFor={`installment-date-${ipcVersionId}`}>{copy.transferredAtInput}</Label><Input id={`installment-date-${ipcVersionId}`} dir="ltr" placeholder="2026-11-11T10:30:00+02:00" value={transferredAt} onChange={(event) => setTransferredAt(event.target.value)} /><p className="text-xs text-muted-foreground">{copy.transferredAtHelper}</p></div>
        <div className="space-y-2 sm:col-span-2"><Label htmlFor={`installment-evidence-${ipcVersionId}`}>{copy.transferEvidenceInput}</Label><FileDropInput key={fileInputVersion} id={`installment-evidence-${ipcVersionId}`} type="file" multiple accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={(event) => {
          const selected = Array.from(event.target.files ?? []);
          setFiles(selected); setFileVersionIds({});
          void Promise.all(selected.map(async (file, index) => {
            const evidenceFingerprint = JSON.stringify({ contractId, ipcVersionId, businessVersion: position.ipcVersionRef.businessVersion, expectedConcurrencyVersion: position.recordVersion, fileIndex: index, file: await fileContentFingerprint(file) });
            const id = await readPaymentEvidenceVersion(`transfer-evidence:${ipcVersionId}`, evidenceFingerprint);
            return id ? [await fileKey(file, index), id] as const : null;
          })).then((restored) => setFileVersionIds(Object.fromEntries(restored.filter((entry): entry is readonly [string, string] => entry !== null)))).catch(() => setError(copy.evidenceUploadFailed));
        }} /><p className="text-xs text-muted-foreground">{new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US").format(Object.keys(fileVersionIds).length)} / {new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US").format(files.length)}</p>
          {Object.values(fileVersionIds).map((fileVersionId, index) => <SiteEvidencePreview
            key={fileVersionId}
            closeLabel={previewCopy.closePreview}
            downloadLabel={previewCopy.openOrDownloadFile}
            failedLabel={previewCopy.previewFailed}
            href={`/api/contracts/${encodeURIComponent(contractId)}/ipc-versions/${encodeURIComponent(ipcVersionId)}/evidence/payment-transfer/${encodeURIComponent(fileVersionId)}/content`}
            label={`${copy.transferEvidenceInput} ${new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US").format(index + 1)}`}
            loadingLabel={previewCopy.previewLoading}
            previewLabel={previewCopy.previewFile}
            unsupportedLabel={previewCopy.previewUnsupported}
          />)}
        </div>
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <Button type="button" variant="outline" disabled={busy !== null || files.length < 1 || files.length > 10} onClick={() => { setBusy("upload"); void uploadEvidence().then((ids) => { if (ids?.length === files.length) { setMessage(copy.uploaded); setMessageState("status"); } }).catch(() => setError(copy.evidenceUploadFailed)).finally(() => setBusy(null)); }}>{busy === "upload" ? copy.uploadTransferEvidenceWorking : copy.uploadTransferEvidence}</Button>
          <Button type="button" disabled={busy !== null || files.length < 1 || files.length > 10} onClick={() => void submit()}>{busy === "record" ? copy.recordingInstallment : copy.recordInstallment}</Button>
        </div>
        {message ? <p role={messageState === "error" ? "alert" : "status"} className="text-sm sm:col-span-2">{message}</p> : null}
      </CardContent>
    </Card>
  );
}
