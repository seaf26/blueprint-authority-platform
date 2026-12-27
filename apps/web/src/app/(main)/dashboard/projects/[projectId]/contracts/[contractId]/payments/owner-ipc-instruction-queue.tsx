"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import Link from "next/link";

import { OwnerIpcMoneyPreview } from "./owner-ipc-money-preview";
import { ChevronDown, TriangleAlert } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ShortRef } from "@/components/short-ref";
import { type DashboardLocale, dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import { minorToInput, parseMoneyToMinor } from "@/lib/i18n/money.mjs";
import { paymentCertificateCopy } from "@/lib/i18n/payment-certificate-copy";
import { formatQuantity } from "@/lib/i18n/quantity.mjs";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import { SiteEvidencePreview } from "@/app/(main)/dashboard/site/site-evidence-preview";
import type { PendingOwnerIpcClaim } from "@/server/auth/dashboard-data.mjs";
import { PaymentMutationStatus } from "./payment-mutation-status";
import { clearPaymentCommandId, clearPaymentEvidenceVersion, fileContentFingerprint, paymentCsrfToken, readPaymentEvidenceVersion, stablePaymentCommandId, storePaymentEvidenceVersion } from "./ipc-payment-command";

import { FileDropInput } from "@/components/file-drop-input";
type QueueResponse = { status: string; items?: PendingOwnerIpcClaim[] };
type Command = { fingerprint: string; id: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function csrf() {
  return document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1] ?? "";
}

export function OwnerIpcInstructionQueue({ contractId, locale, timeZone, certificatesPath = null }: {
  contractId: string;
  locale: DashboardLocale;
  timeZone: string;
  /** Set when the contract has payment rules: the amount is then approved on the certificate, never typed here. */
  certificatesPath?: string | null;
}) {
  const copy = dashboardMessages[locale].workspace.payments.ownerQueue;
  const previewCopy = dashboardMessages[locale].siteInspection;
  const [state, setState] = useState<"loading" | "ready" | "hidden" | "unavailable">("loading");
  const [items, setItems] = useState<PendingOwnerIpcClaim[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [payableAmounts, setPayableAmounts] = useState<Record<string, string>>({});
  const [payableCurrencies, setPayableCurrencies] = useState<Record<string, string>>({});
  const [payableFiles, setPayableFiles] = useState<Record<string, File | null>>({});
  const [payableEvidence, setPayableEvidence] = useState<Record<string, string>>({});
  const [expandedClaims, setExpandedClaims] = useState<Record<string, boolean> | null>(null);
  const commands = useRef<Record<string, Command>>({});
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);

  const refresh = useCallback(async (alive?: () => boolean) => {
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-claims/owner-queue`, {
        cache: "no-store",
      });
      const body = (await response.json().catch(() => null)) as QueueResponse | null;
      if (alive && !alive()) return;
      if (response.status === 401 || response.status === 403 || response.status === 404) return setState("hidden");
      if (!response.ok || !Array.isArray(body?.items)) return setState("unavailable");
      const nextItems = body.items;
      setItems(nextItems);
      setExpandedClaims((current) => current === null
        ? Object.fromEntries(nextItems.map((item, index) => [item.claimId, index === 0]))
        : Object.fromEntries(nextItems.map((item) => [item.claimId, current[item.claimId] ?? false])));
      setState("ready");
    } catch {
      if (!alive || alive()) setState("unavailable");
    }
  }, [contractId]);

  useEffect(() => {
    let alive = true;
    if (!UUID.test(contractId)) {
      setState("hidden");
      return;
    }
    void refresh(() => alive);
    return () => { alive = false; };
  }, [contractId, refresh]);

  async function issueInstruction(item: PendingOwnerIpcClaim) {
    const amountText = payableAmounts[item.claimId]?.trim() ?? "";
    const currency = (payableCurrencies[item.claimId] ?? "").trim().toUpperCase();
    const fileVersionId = payableEvidence[item.claimId];
    if (!/^[A-Z]{3}$/.test(currency)) { setMessage(copy.currencyInvalid); return; }
    // Typed in the currency's main unit (EGP 142,500.00); the API keeps exact minor units.
    const amountMinor = parseMoneyToMinor(amountText, currency);
    if (amountMinor === null || amountMinor > 99999999999999) { setMessage(copy.amountInvalid); return; }
    if (!fileVersionId) { setMessage(copy.payableRequired); return; }
    const fingerprint = JSON.stringify({
      claimId: item.claimId,
      businessVersion: item.businessVersion,
      concurrencyVersion: item.concurrencyVersion,
      amountMinor,
      currency,
      fileVersionId,
    });
    const existing = commands.current[item.claimId];
    const commandId = existing?.fingerprint === fingerprint ? existing.id : await stablePaymentCommandId(`owner-instruction:${item.claimId}`, fingerprint);
    if (!commandId) { setMessage(copy.unconfirmed); return; }
    commands.current[item.claimId] = { fingerprint, id: commandId };
    setBusy(item.claimId);
    setMessage("");
    try {
      const response = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-claims/${encodeURIComponent(item.claimId)}/owner-approve`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf(), "Idempotency-Key": commandId },
          body: JSON.stringify({
            commandId,
            expectedBusinessVersion: item.businessVersion,
            expectedConcurrencyVersion: item.concurrencyVersion,
            approvedPayableMinor: amountMinor,
            approvedPayableCurrency: currency,
            approvedPayableEvidenceFileVersionId: fileVersionId,
          }),
        },
      );
      const body = (await response.json().catch(() => null)) as { status?: string } | null;
      if (response.status === 403 && body?.status === "subscription-required") {
        setMessage(dashboardMessages[locale].workspace.payments.subscriptionRequired);
      } else if (response.status === 401 || response.status === 403 || response.status === 404) {
        setState("hidden");
        setMessage(copy.contractUnavailable);
      } else if (response.status === 409) {
        delete commands.current[item.claimId];
        await clearPaymentCommandId(`owner-instruction:${item.claimId}`, fingerprint);
        setMessage(copy.conflict);
        await refresh();
      } else if (!response.ok || !["instructed", "replayed"].includes(body?.status ?? "")) {
        setMessage(copy.unconfirmed);
      } else {
        delete commands.current[item.claimId];
        await clearPaymentCommandId(`owner-instruction:${item.claimId}`, fingerprint);
        clearDirty(`${item.claimId}:payable`);
        clearDirty(`${item.claimId}:dispute`);
        const payableFile = payableFiles[item.claimId];
        if (payableFile) await clearPaymentEvidenceVersion(`payable-evidence:${item.claimId}`, JSON.stringify({ claimId: item.claimId, businessVersion: item.businessVersion, concurrencyVersion: item.concurrencyVersion, file: await fileContentFingerprint(payableFile) }));
        setItems((current) => current.filter((claim) => claim.claimId !== item.claimId));
        setMessage(copy.recorded);
        window.dispatchEvent(new CustomEvent("payment-ipc-status-history:refresh"));
        await refresh();
      }
    } catch {
      setMessage(copy.unconfirmed);
    } finally {
      setBusy(null);
    }
  }

  async function uploadPayableEvidence(item: PendingOwnerIpcClaim) {
    const file = payableFiles[item.claimId];
    if (!file) { setMessage(copy.payableRequired); return; }
    if (file.size < 1 || file.size > 20 * 1024 * 1024 || !/\.(pdf|jpe?g|png)$/i.test(file.name)) { setMessage(copy.fileInvalid); return; }
    const fingerprint = JSON.stringify({ claimId: item.claimId, businessVersion: item.businessVersion, concurrencyVersion: item.concurrencyVersion, file: await fileContentFingerprint(file) });
    const commandId = await stablePaymentCommandId(`payable-evidence:${item.claimId}`, fingerprint);
    if (!commandId) { setMessage(copy.uploadFailed); return; }
    const csrfToken = paymentCsrfToken();
    if (!csrfToken) { setMessage(copy.unconfirmed); return; }
    const form = new FormData();
    form.set("businessVersion", String(item.businessVersion));
    form.set("expectedConcurrencyVersion", String(item.concurrencyVersion));
    form.set("file", file, file.name);
    setBusy(`upload:${item.claimId}`); setMessage("");
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/ipc-versions/${encodeURIComponent(item.claimId)}/evidence/approved-payable`, {
        method: "POST", credentials: "same-origin", headers: { "X-CSRF-Token": csrfToken, "Idempotency-Key": commandId }, body: form,
      });
      const body = await response.json().catch(() => null) as { status?: string; fileVersionId?: string } | null;
      if ([401, 403, 404].includes(response.status)) setMessage(copy.denied);
      else if (response.status === 409) { await clearPaymentCommandId(`payable-evidence:${item.claimId}`, fingerprint); setMessage(copy.conflict); await refresh(); }
      else if (!response.ok || !body || !UUID.test(body.fileVersionId ?? "") || !["uploaded", "replayed"].includes(body.status ?? "")) setMessage(copy.uploadFailed);
      else {
        setPayableEvidence((current) => ({ ...current, [item.claimId]: body.fileVersionId! }));
        await storePaymentEvidenceVersion(`payable-evidence:${item.claimId}`, fingerprint, body.fileVersionId!);
        await clearPaymentCommandId(`payable-evidence:${item.claimId}`, fingerprint);
        setMessage(copy.uploaded);
      }
    } catch { setMessage(copy.uploadFailed); }
    finally { setBusy(null); }
  }

  async function dispute(item: PendingOwnerIpcClaim) {
    const reason = reasons[item.claimId]?.trim() ?? "";
    if (reason.length < 5) { setMessage(copy.disputeRequired); return; }
    const fingerprint = JSON.stringify({ claimId: item.claimId, version: item.businessVersion, reason });
    const prior = commands.current[`dispute:${item.claimId}`];
    const commandId = prior?.fingerprint === fingerprint ? prior.id : crypto.randomUUID();
    commands.current[`dispute:${item.claimId}`] = { fingerprint, id: commandId };
    setBusy(item.claimId); setMessage("");
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-claims/${encodeURIComponent(item.claimId)}/owner-dispute`, {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf(), "Idempotency-Key": commandId },
        body: JSON.stringify({ commandId, expectedBusinessVersion: item.businessVersion, expectedConcurrencyVersion: item.concurrencyVersion, reason }),
      });
      const body = await response.json().catch(() => null) as { status?: string } | null;
      if (response.status === 403 && body?.status === "subscription-required") setMessage(dashboardMessages[locale].workspace.payments.subscriptionRequired);
      else if (response.status === 401 || response.status === 403 || response.status === 404) { setState("hidden"); setMessage(copy.contractUnavailable); }
      else if (response.status === 409) { delete commands.current[`dispute:${item.claimId}`]; setMessage(copy.conflict); await refresh(); }
      else if (!response.ok || !["disputed", "replayed"].includes(body?.status ?? "")) setMessage(copy.unconfirmed);
      else {
        delete commands.current[`dispute:${item.claimId}`];
        clearDirty(`${item.claimId}:dispute`);
        clearDirty(`${item.claimId}:payable`);
        setItems((current) => current.filter((claim) => claim.claimId !== item.claimId));
        setMessage(copy.disputeRecorded);
        window.dispatchEvent(new CustomEvent("payment-ipc-owner-dispute:refresh"));
        await refresh();
      }
    } catch { setMessage(copy.unconfirmed); }
    finally { setBusy(null); }
  }

  // Sections this account cannot use stay out of the way; only an access change during an action is explained.
  if (state === "hidden") return message ? <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status">{message}</p> : null;
  if (state === "loading") return <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status">{copy.loading}</p>;
  if (state === "unavailable") return <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status">{copy.unavailable}</p>;
  if (items.length === 0)
    return <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}><CardContent className="pt-6 text-sm">{copy.empty}</CardContent></Card>;

  return (
    <section lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} aria-labelledby="owner-ipc-queue-heading" className="flex flex-col gap-4">
      <div>
        <h2 id="owner-ipc-queue-heading" className="text-xl font-semibold tracking-tight">{copy.title}</h2>
        <p className="text-muted-foreground text-sm">{certificatesPath ? paymentCertificateCopy[locale].queueHint : copy.description}</p>
      </div>
      {items.map((item, index) => (
        <details
          key={item.claimId}
          open={expandedClaims?.[item.claimId] ?? (expandedClaims === null && index === 0)}
          onToggle={(event) => {
            const isOpen = event.currentTarget.open;
            setExpandedClaims((current) => ({ ...(current ?? {}), [item.claimId]: isOpen }));
          }}
          className="group overflow-hidden rounded-lg border bg-card shadow-sm"
        >
          <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 px-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset [&::-webkit-details-marker]:hidden">
            <span className="min-w-0">
              <span className="block font-medium">{copy.claim} <ShortRef id={item.claimId} /> · {copy.version} <bdi dir="ltr">{item.businessVersion}</bdi></span>
              <span className="block text-sm text-muted-foreground">
                {copy.submitted} <time dateTime={item.submittedAt} dir="auto">{formatProjectDateTime(item.submittedAt, locale, timeZone)}</time>
                {" · "}{copy.certifiedQuantity} <bdi dir="ltr">{formatQuantity(item.certifiedQuantity, locale)}</bdi>
              </span>
            </span>
            <span className="inline-flex shrink-0 items-center gap-2 text-sm text-muted-foreground">
              {copy.reviewClaim}
              <ChevronDown aria-hidden="true" className="size-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
            </span>
          </summary>
          <Card className="rounded-none border-0 border-t shadow-none">
          <CardContent className="space-y-4">
            <ul className="space-y-2 text-sm" aria-label={copy.workItems}>
              {item.lines.map((line) => (
                <li key={line.workItemId} className="space-y-2">
                  <p>{copy.workItem} <ShortRef id={line.workItemId} /> · {copy.claimed} <bdi dir="ltr">{formatQuantity(line.submittedQuantity, locale)} {line.unit}</bdi></p>
                  <p>{copy.acceptedSource} <ShortRef id={line.acceptedQuantityRef.recordId} /> · {copy.acceptedQuantity} <bdi dir="ltr">{formatQuantity(line.acceptedQuantity, locale)} {line.unit}</bdi></p>
                  <p>{copy.remainingClaimable} <bdi dir="ltr">{formatQuantity(line.remainingClaimableQuantity, locale)} {line.unit}</bdi></p>
                  {line.qsLineDecision ? (
                    <div className="rounded-md bg-muted/50 p-3 text-sm">
                      <p className="font-medium">{copy.qsLineDecision}</p>
                      <p>{copy.certifiedQuantity}: <bdi dir="ltr">{formatQuantity(line.qsLineDecision.certifiedQuantity, locale)} {line.unit}</bdi></p>
                      {line.qsLineDecision.measuredQuantity !== null ? <p>{copy.qsMeasuredQuantity}: <bdi dir="ltr">{formatQuantity(line.qsLineDecision.measuredQuantity, locale)} {line.unit}</bdi></p> : null}
                      {line.qsLineDecision.reductionReason ? <p>{copy.qsReductionReason}: <bdi dir="auto">{line.qsLineDecision.reductionReason}</bdi></p> : null}
                    </div>
                  ) : <p className="text-sm text-muted-foreground">{copy.legacyQsLineDecision}</p>}
                  {line.conditions.map((condition) => (
                    <Alert key={`${condition.responsibleCompanyId}-${condition.description}`} className="border-primary/50 bg-primary/5">
                      <TriangleAlert className="size-4" />
                      <AlertTitle>{copy.gradeBCondition}</AlertTitle>
                      <AlertDescription>
                        <bdi dir="auto">{condition.description}</bdi> {copy.conditionDoesNotBlock}
                        <span className="mt-1 block">{copy.conditionResponsibleCompany}: <ShortRef id={condition.responsibleCompanyId} /></span>
                      </AlertDescription>
                    </Alert>
                  ))}
                  {line.qsEvidenceFileVersionIds.map((fileVersionId, index) => (
                    <SiteEvidencePreview
                      key={fileVersionId}
                      closeLabel={previewCopy.closePreview}
                      downloadLabel={previewCopy.openOrDownloadFile}
                      failedLabel={previewCopy.previewFailed}
                      href={`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-claims/owner-queue/${encodeURIComponent(item.claimId)}/lines/${encodeURIComponent(line.claimLineId)}/evidence/${encodeURIComponent(fileVersionId)}`}
                      label={interpolate(previewCopy.evidenceFor, { number: new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(index + 1) })}
                      loadingLabel={previewCopy.previewLoading}
                      previewLabel={previewCopy.previewFile}
                      unsupportedLabel={previewCopy.previewUnsupported}
                    />
                  ))}
                </li>
              ))}
            </ul>
            {certificatesPath ? (
              <Button asChild>
                <Link href={`${certificatesPath}/${encodeURIComponent(item.claimId)}`}>{paymentCertificateCopy[locale].review}</Link>
              </Button>
            ) : (
            <>
            <OwnerIpcMoneyPreview
              contractId={contractId}
              claimId={item.claimId}
              locale={locale}
              disabled={busy !== null}
              onUse={(amountMinor, currency) => {
                markDirty(`${item.claimId}:payable`);
                setPayableAmounts((current) => ({ ...current, [item.claimId]: minorToInput(amountMinor, currency) }));
                setPayableCurrencies((current) => ({ ...current, [item.claimId]: currency }));
              }}
            />
            <div className="grid max-w-3xl gap-3 rounded-md border p-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor={`owner-payable-${item.claimId}`}>{copy.payableAmountMinor}</Label>
                <Input id={`owner-payable-${item.claimId}`} inputMode="decimal" dir="ltr" disabled={busy !== null} value={payableAmounts[item.claimId] ?? ""} onChange={(event) => { markDirty(`${item.claimId}:payable`); setPayableAmounts((current) => ({ ...current, [item.claimId]: event.target.value })); }} />
              </div>
              <div className="space-y-2">
                <Label htmlFor={`owner-currency-${item.claimId}`}>{copy.currency}</Label>
                <Input id={`owner-currency-${item.claimId}`} autoCapitalize="characters" maxLength={3} dir="ltr" disabled={busy !== null} value={payableCurrencies[item.claimId] ?? ""} onChange={(event) => { markDirty(`${item.claimId}:payable`); setPayableCurrencies((current) => ({ ...current, [item.claimId]: event.target.value.toUpperCase() })); }} />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor={`owner-payable-evidence-${item.claimId}`}>{copy.payableEvidence}</Label>
                <FileDropInput id={`owner-payable-evidence-${item.claimId}`} type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" disabled={busy !== null} onChange={async (event) => {
                  const file = event.target.files?.[0] ?? null;
                  markDirty(`${item.claimId}:payable`);
                  setPayableEvidence((current) => { const next = { ...current }; delete next[item.claimId]; return next; });
                  setPayableFiles((current) => ({ ...current, [item.claimId]: file }));
                  if (file) {
                    try {
                      const fingerprint = JSON.stringify({ claimId: item.claimId, businessVersion: item.businessVersion, concurrencyVersion: item.concurrencyVersion, file: await fileContentFingerprint(file) });
                      const saved = await readPaymentEvidenceVersion(`payable-evidence:${item.claimId}`, fingerprint);
                      if (saved) setPayableEvidence((current) => ({ ...current, [item.claimId]: saved }));
                    } catch { setMessage(copy.unconfirmed); }
                  }
                }} />
                {payableEvidence[item.claimId] ? <p className="text-xs text-muted-foreground">{copy.uploaded}: <ShortRef id={payableEvidence[item.claimId]} /></p> : null}
                {payableEvidence[item.claimId] ? <SiteEvidencePreview
                  closeLabel={previewCopy.closePreview}
                  downloadLabel={previewCopy.openOrDownloadFile}
                  failedLabel={previewCopy.previewFailed}
                  href={`/api/contracts/${encodeURIComponent(contractId)}/ipc-versions/${encodeURIComponent(item.claimId)}/evidence/approved-payable/${encodeURIComponent(payableEvidence[item.claimId])}/content`}
                  label={copy.payableEvidence}
                  loadingLabel={previewCopy.previewLoading}
                  previewLabel={previewCopy.previewFile}
                  unsupportedLabel={previewCopy.previewUnsupported}
                /> : null}
                <Button type="button" variant="outline" disabled={busy !== null || !payableFiles[item.claimId]} onClick={() => void uploadPayableEvidence(item)}>
                  {busy === `upload:${item.claimId}` ? copy.uploading : copy.uploadEvidence}
                </Button>
                <p className="text-xs text-muted-foreground">{copy.amountHelper}</p>
              </div>
            </div>
            <Button type="button" disabled={busy !== null} onClick={() => void issueInstruction(item)}>
              {busy === item.claimId ? copy.issuingInstruction : copy.issueInstruction}
            </Button>
            </>
            )}
            <div className="max-w-2xl space-y-2 border-t pt-4">
              <Label htmlFor={`owner-dispute-reason-${item.claimId}`}>{copy.disputeReason}</Label>
              <Textarea id={`owner-dispute-reason-${item.claimId}`} dir="auto" maxLength={4000} disabled={busy !== null} value={reasons[item.claimId] ?? ""} onChange={(event) => { markDirty(`${item.claimId}:dispute`); setReasons((current) => ({ ...current, [item.claimId]: event.target.value })); }} />
              <Button type="button" variant="outline" disabled={busy !== null} onClick={() => void dispute(item)}>
                {busy === item.claimId ? copy.disputing : copy.disputeForReview}
              </Button>
            </div>
          </CardContent>
          </Card>
        </details>
      ))}
      {hasUnsavedChanges ? <p role="status" aria-live="polite" className="text-sm font-medium text-warning">{copy.unsavedChanges}</p> : null}
      <PaymentMutationStatus message={message} locale={locale} />
    </section>
  );
}
