"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ChevronDown, TriangleAlert } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ShortRef } from "@/components/short-ref";
import { type DashboardLocale, dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import { canonicalQuantity, formatQuantity, trimQuantity } from "@/lib/i18n/quantity.mjs";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import type { PendingQsIpcClaim } from "@/server/auth/dashboard-data.mjs";
import { PaymentMutationStatus } from "./payment-mutation-status";
import { SiteEvidencePreview } from "@/app/(main)/dashboard/site/site-evidence-preview";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";

import { FileDropInput } from "@/components/file-drop-input";
type QueueResponse = { status: string; items?: PendingQsIpcClaim[] };
type Command = { fingerprint: string; id: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DECIMAL = /^(?:0|[1-9][0-9]{0,20})\.[0-9]{9}$/;

function csrf() {
  return document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1] ?? "";
}

function decimalAtomic(value: string) {
  return BigInt(value.replace(".", ""));
}

function decimalFromAtomic(value: bigint) {
  return `${value / 1000000000n}.${String(value % 1000000000n).padStart(9, "0")}`;
}

export function QsIpcCertificationQueue({ contractId, locale, timeZone }: { contractId: string; locale: DashboardLocale; timeZone: string }) {
  const copy = dashboardMessages[locale].workspace.payments.qs;
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.unsavedChangesConfirm);
  const previewCopy = dashboardMessages[locale].siteInspection;
  const [state, setState] = useState<"loading" | "ready" | "hidden" | "unavailable">("loading");
  const [items, setItems] = useState<PendingQsIpcClaim[]>([]);
  const [quantities, setQuantities] = useState<Record<string, Record<string, string>>>({});
  const [measuredQuantities, setMeasuredQuantities] = useState<Record<string, Record<string, string>>>({});
  const [reasons, setReasons] = useState<Record<string, Record<string, string>>>({});
  const [evidenceIds, setEvidenceIds] = useState<Record<string, Record<string, string[]>>>({});
  const [evidencePreviewFiles, setEvidencePreviewFiles] = useState<Record<string, Record<string, File[]>>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [expandedClaims, setExpandedClaims] = useState<Record<string, boolean> | null>(null);
  const dirtyClaims = useRef<Set<string>>(new Set());
  const commands = useRef<Record<string, Command>>({});
  const evidenceUploadCommands = useRef<Record<string, { fingerprint: string; id: string }>>({});

  function setReviewDirty(claimId: string, dirty: boolean) {
    const next = new Set(dirtyClaims.current);
    if (dirty) next.add(claimId);
    else next.delete(claimId);
    dirtyClaims.current = next;
    const key = `qs-ipc-review:${claimId}`;
    if (dirty) markDirty(key);
    else clearDirty(key);
  }

  const refresh = useCallback(async (alive?: () => boolean) => {
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-claims/qs-queue`, { cache: "no-store" });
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

  function changeQuantity(claimId: string, lineId: string, value: string) {
    setReviewDirty(claimId, true);
    setQuantities((current) => ({ ...current, [claimId]: { ...current[claimId], [lineId]: value } }));
    delete commands.current[claimId];
  }

  function changeReason(claimId: string, lineId: string, value: string) {
    setReviewDirty(claimId, true);
    setReasons((current) => ({ ...current, [claimId]: { ...current[claimId], [lineId]: value } }));
    delete commands.current[claimId];
  }

  function changeMeasuredQuantity(claimId: string, lineId: string, value: string) {
    setReviewDirty(claimId, true);
    setMeasuredQuantities((current) => ({ ...current, [claimId]: { ...current[claimId], [lineId]: value } }));
    delete commands.current[claimId];
  }

  function selectEvidenceFile(item: PendingQsIpcClaim, lineId: string, file: File) {
    setEvidencePreviewFiles((current) => ({
      ...current,
      [item.claimId]: {
        ...current[item.claimId],
        [lineId]: [...(current[item.claimId]?.[lineId] ?? []), file],
      },
    }));
    void uploadEvidence(item, lineId, file);
  }

  async function certify(event: FormEvent<HTMLFormElement>, item: PendingQsIpcClaim) {
    event.preventDefault();
    const lineDecisions = item.lines.map((line) => ({
      claimLineId: line.claimLineId,
      certifiedQuantity: canonicalQuantity(quantities[item.claimId]?.[line.claimLineId]?.trim() || line.submittedQuantity),
      measuredQuantity: measuredQuantities[item.claimId]?.[line.claimLineId]?.trim() ? canonicalQuantity(measuredQuantities[item.claimId][line.claimLineId]) : null,
      reductionReason: reasons[item.claimId]?.[line.claimLineId]?.trim() || null,
      evidenceFileVersionIds: evidenceIds[item.claimId]?.[line.claimLineId] ?? [],
    }));
    if (lineDecisions.some((line) => !DECIMAL.test(line.certifiedQuantity))) { setMessage(copy.invalidDecimal); return; }
    if (lineDecisions.some((line) => line.measuredQuantity !== null && !DECIMAL.test(line.measuredQuantity))) { setMessage(copy.invalidDecimal); return; }
    if (lineDecisions.some((line, index) => decimalAtomic(line.certifiedQuantity) > decimalAtomic(item.lines[index].submittedQuantity))) { setMessage(copy.exceedsSubmitted); return; }
    const certifiedBySource = new Map<string, { quantity: bigint; maximum: bigint }>();
    lineDecisions.forEach((line, index) => {
      const source = item.lines[index].acceptedQuantityRef;
      const key = `${source.recordId}:${source.businessVersion}`;
      const existing = certifiedBySource.get(key);
      certifiedBySource.set(key, {
        quantity: (existing?.quantity ?? 0n) + decimalAtomic(line.certifiedQuantity),
        maximum: decimalAtomic(item.lines[index].maximumSupportedQuantity),
      });
    });
    if ([...certifiedBySource.values()].some(({ quantity, maximum }) => quantity > maximum)) { setMessage(copy.unsupportedExcess); return; }
    if (lineDecisions.some((line, index) => decimalAtomic(line.certifiedQuantity) < decimalAtomic(item.lines[index].submittedQuantity) && !line.reductionReason)) { setMessage(copy.reductionReasonRequired); return; }
    const totalAtomic = lineDecisions.reduce((sum, line) => sum + decimalAtomic(line.certifiedQuantity), 0n);
    const qsQuantity = `${totalAtomic / 1000000000n}.${String(totalAtomic % 1000000000n).padStart(9, "0")}`;
    const reductionReason = null;
    const fingerprint = JSON.stringify({ item: item.claimId, businessVersion: item.businessVersion, concurrencyVersion: item.concurrencyVersion, lineDecisions });
    const command = commands.current[item.claimId];
    const commandId = command?.fingerprint === fingerprint ? command.id : crypto.randomUUID();
    commands.current[item.claimId] = { fingerprint, id: commandId };
    setBusy(item.claimId);
    setMessage("");
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-claims/${encodeURIComponent(item.claimId)}/qs-certify`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf(), "Idempotency-Key": commandId },
        body: JSON.stringify({ commandId, expectedBusinessVersion: item.businessVersion, expectedConcurrencyVersion: item.concurrencyVersion, qsQuantity, reductionReason, lineDecisions }),
      });
      const body = (await response.json().catch(() => null)) as { status?: string; decision?: { certifiedQuantity?: string; reductionReason?: string | null } } | null;
      if (response.status === 403 && body?.status === "subscription-required") {
        setMessage(dashboardMessages[locale].workspace.payments.subscriptionRequired);
      } else if (response.status === 401 || response.status === 403 || response.status === 404) {
        setState("hidden");
        setMessage(copy.contractUnavailable);
      } else if (response.status === 409) {
        delete commands.current[item.claimId];
        setMessage(copy.conflict);
        await refresh();
      } else if (response.status === 422) {
        delete commands.current[item.claimId];
        setMessage(body?.status === "unsupported-excess" ? copy.unsupportedExcess : copy.invalidReduction);
      } else if (!response.ok || !["certified", "replayed"].includes(body?.status ?? "")) {
        setMessage(copy.unconfirmed);
      } else {
        delete commands.current[item.claimId];
        setReviewDirty(item.claimId, false);
        setItems((current) => current.filter((claim) => claim.claimId !== item.claimId));
        setMessage(interpolate(copy.recorded, { quantity: body?.decision?.certifiedQuantity ?? qsQuantity }));
        await refresh();
        window.dispatchEvent(new CustomEvent("payment-ipc-qs-history:refresh"));
      }
    } catch {
      setMessage(copy.unconfirmed);
    } finally {
      setBusy(null);
    }
  }

  async function uploadEvidence(item: PendingQsIpcClaim, lineId: string, file: File) {
    const key = `${item.claimId}:${lineId}`;
    const fingerprint = `${file.name}\u0000${file.size}\u0000${file.lastModified}\u0000${file.type}`;
    const previousCommand = evidenceUploadCommands.current[key];
    const commandId = previousCommand?.fingerprint === fingerprint ? previousCommand.id : crypto.randomUUID();
    evidenceUploadCommands.current[key] = { fingerprint, id: commandId };
    const form = new FormData(); form.append("file", file, file.name);
    setReviewDirty(item.claimId, true);
    setBusy(item.claimId); setMessage("");
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-claims/${encodeURIComponent(item.claimId)}/lines/${encodeURIComponent(lineId)}/qs-evidence`, { method: "POST", credentials: "same-origin", headers: { "X-CSRF-Token": csrf(), "Idempotency-Key": commandId }, body: form });
      const body = (await response.json().catch(() => null)) as { status?: string; fileVersionId?: string } | null;
      if (response.status === 403 && body?.status === "subscription-required") { delete evidenceUploadCommands.current[key]; setMessage(dashboardMessages[locale].workspace.payments.subscriptionRequired); return; }
      if (!response.ok || !body?.fileVersionId || !UUID.test(body.fileVersionId)) {
        if ([400, 401, 403, 404, 409, 413, 422].includes(response.status)) delete evidenceUploadCommands.current[key];
        setMessage(response.status === 403 || response.status === 404 ? copy.contractUnavailable : copy.evidenceUnavailable);
        return;
      }
      delete evidenceUploadCommands.current[key];
      setEvidenceIds((current) => ({ ...current, [item.claimId]: { ...current[item.claimId], [lineId]: [...(current[item.claimId]?.[lineId] ?? []), body.fileVersionId!] } }));
      setMessage(copy.evidenceUploaded);
    } catch { setMessage(copy.evidenceUnavailable); }
    finally { setBusy(null); }
  }

  // Sections this account cannot use stay out of the way; only an access change during an action is explained.
  if (state === "hidden") return message ? <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status">{message}</p> : null;
  if (state === "loading") return <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status">{copy.loading}</p>;
  if (state === "unavailable") return <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status">{copy.unavailable}</p>;
  if (items.length === 0) return <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}><CardContent className="pt-6 text-sm">{copy.empty}</CardContent></Card>;

  return (
    <section lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} aria-labelledby="qs-certification-heading" className="flex flex-col gap-4">
      <div>
        <h2 id="qs-certification-heading" className="text-xl font-semibold tracking-tight">{copy.title}</h2>
        <p className="text-muted-foreground text-sm">{copy.description}</p>
      </div>
      {hasUnsavedChanges ? <Alert role="status"><AlertDescription>{copy.unsavedChangesConfirm}</AlertDescription></Alert> : null}
      {items.map((item, index) => {
        const submittedByAcceptedSource = new Map<string, bigint>();
        for (const line of item.lines) {
          const source = line.acceptedQuantityRef;
          const key = `${source.recordId}:${source.businessVersion}`;
          submittedByAcceptedSource.set(key, (submittedByAcceptedSource.get(key) ?? 0n) + decimalAtomic(line.submittedQuantity));
        }
        return (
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
                <span className="block font-medium">
                  {copy.claim} <ShortRef id={item.claimId} /> · {copy.version}{" "}
                  <bdi dir="ltr">{item.businessVersion}</bdi>
                </span>
                <span className="block text-sm text-muted-foreground">
                  {copy.submitted} <bdi dir="ltr">{formatQuantity(item.submittedQuantity, locale)}</bdi> ·{" "}
                  <time dateTime={item.submittedAt} dir="auto">
                    {formatProjectDateTime(item.submittedAt, locale, timeZone)}
                  </time>
                </span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-2 text-sm text-muted-foreground">
                {copy.reviewClaim}
                <ChevronDown aria-hidden="true" className="size-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
              </span>
            </summary>
            <form onSubmit={(event) => certify(event, item)}>
              <Card className="rounded-none border-0 border-t shadow-none">
              <CardContent className="space-y-4">
            {item.revisionContext && (
              <Alert className="border-warning/50 bg-warning-bg">
                <TriangleAlert className="size-4" />
                <AlertTitle>{copy.returnedRevision}</AlertTitle>
                <AlertDescription className="space-y-1">
                  <p>{copy.previousClaim}: <ShortRef id={item.revisionContext.previousClaimId} /> · {copy.version} <bdi dir="ltr">{item.revisionContext.previousBusinessVersion}</bdi></p>
                  <p>{copy.returnedComments}: <bdi dir="auto">{item.revisionContext.returnComments}</bdi></p>
                  <p>{copy.returnedAt}: <time dateTime={item.revisionContext.returnedAt} dir="auto">{formatProjectDateTime(item.revisionContext.returnedAt, locale, timeZone)}</time></p>
                </AlertDescription>
              </Alert>
            )}
                <ul className="space-y-1 text-sm" aria-label={copy.submittedWorkItems}>
                  {item.lines.map((line) => {
                    const key = `${line.acceptedQuantityRef.recordId}:${line.acceptedQuantityRef.businessVersion}`;
                    const sourceSubmitted = submittedByAcceptedSource.get(key) ?? decimalAtomic(line.submittedQuantity);
                    const exceedsSupported = sourceSubmitted > decimalAtomic(line.maximumSupportedQuantity);
                    return (
                    <li key={line.workItemId} className="space-y-2">
                      <p>
                        {copy.workItem} <ShortRef id={line.workItemId} /> · {copy.submitted}{" "}
                        <bdi dir="ltr">{formatQuantity(line.submittedQuantity, locale)} {line.unit}</bdi>
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {copy.previouslyQsCertified}: <bdi dir="ltr">{formatQuantity(line.previouslyQsCertifiedQuantity, locale)} {line.unit}</bdi>
                      </p>
                      <p className="text-xs text-muted-foreground">{copy.previouslyQsCertifiedNote}</p>
                      {exceedsSupported ? (
                        <Alert variant="destructive">
                          <TriangleAlert aria-hidden="true" className="size-4" />
                          <AlertTitle>{copy.unsupportedExcess}</AlertTitle>
                          <AlertDescription>
                            {copy.unsupportedExcessNote} {copy.submittedOnSource}: <bdi dir="ltr">{formatQuantity(decimalFromAtomic(sourceSubmitted), locale)} {line.unit}</bdi> · {copy.maximumSupported}: <bdi dir="ltr">{formatQuantity(line.maximumSupportedQuantity, locale)} {line.unit}</bdi>
                          </AlertDescription>
                        </Alert>
                      ) : null}
                      <p className="text-xs text-muted-foreground">
                        {copy.maximumSupported}: <bdi dir="ltr">{formatQuantity(line.maximumSupportedQuantity, locale)} {line.unit}</bdi>
                      </p>
                      {line.contractBaseline ? (
                        <div className="rounded-md border bg-muted/30 p-3 text-sm">
                          <p className="font-medium">{copy.contractBaseline}</p>
                          <p>{copy.contractItemCode}: <bdi dir="ltr">{line.contractBaseline.itemCode}</bdi></p>
                          <p>{copy.contractDescription}: <bdi dir="auto">{line.contractBaseline.description}</bdi></p>
                          <p>{copy.contractDiscipline}: <bdi dir="auto">{line.contractBaseline.discipline}</bdi></p>
                          <p>{copy.contractedQuantity}: {line.contractBaseline.contractedQuantity !== null && line.contractBaseline.unit !== null
                            ? <bdi dir="ltr">{formatQuantity(line.contractBaseline.contractedQuantity, locale)} {line.contractBaseline.unit}</bdi>
                            : copy.contractQuantityUnavailable}</p>
                          <p>{copy.termsSource}: <ShortRef id={line.contractBaseline.termsFileVersionId} /></p>
                          <a className="inline-block underline underline-offset-4" href="#qs-decision-history-heading">{copy.priorLineHistoryLink}</a>
                        </div>
                      ) : <p className="text-sm text-muted-foreground">{copy.contractBaselineUnavailable}</p>}
                      <div className="space-y-1">
                        <p className="text-xs font-medium">{copy.contractorSourceEvidence}</p>
                        {line.evidenceFileVersionIds.map((fileVersionId, index) => (
                          <SiteEvidencePreview
                            key={fileVersionId}
                            closeLabel={previewCopy.closePreview}
                            downloadLabel={previewCopy.openOrDownloadFile}
                            failedLabel={previewCopy.previewFailed}
                            href={`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-claims/qs-queue/${encodeURIComponent(item.claimId)}/lines/${encodeURIComponent(line.claimLineId)}/source-evidence/${encodeURIComponent(fileVersionId)}`}
                            label={interpolate(previewCopy.evidenceFor, { number: new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(index + 1) })}
                            loadingLabel={previewCopy.previewLoading}
                            previewLabel={previewCopy.previewFile}
                            unsupportedLabel={previewCopy.previewUnsupported}
                          />
                        ))}
                      </div>
                      <div className="max-w-sm space-y-2">
                        <Label htmlFor={`qs-measured-${line.claimLineId}`}>{copy.measuredQuantity}</Label>
                        <Input id={`qs-measured-${line.claimLineId}`} dir="ltr" value={measuredQuantities[item.claimId]?.[line.claimLineId] ?? ""} inputMode="decimal" autoComplete="off" disabled={busy === item.claimId} onChange={(event) => changeMeasuredQuantity(item.claimId, line.claimLineId, event.target.value)} />
                        {(() => {
                          const typed = measuredQuantities[item.claimId]?.[line.claimLineId]?.trim();
                          const measured = typed ? canonicalQuantity(typed) : undefined;
                          if (!measured || !DECIMAL.test(measured)) return null;
                          const difference = decimalAtomic(measured) - decimalAtomic(line.submittedQuantity);
                          const variance = `${difference < 0n ? "−" : "+"}${formatQuantity(decimalFromAtomic(difference < 0n ? -difference : difference), locale)}`;
                          return <p className="text-xs text-muted-foreground">{copy.measurementComparison}: <bdi dir="ltr">{formatQuantity(line.submittedQuantity, locale)}</bdi> / <bdi dir="ltr">{formatQuantity(measured, locale)}</bdi> / <bdi dir="ltr">{variance} {line.unit}</bdi></p>;
                        })()}
                        <Label htmlFor={`qs-quantity-${line.claimLineId}`}>{copy.certifiedQuantity}</Label>
                        <Input id={`qs-quantity-${line.claimLineId}`} dir="ltr" value={quantities[item.claimId]?.[line.claimLineId] ?? trimQuantity(line.submittedQuantity)} inputMode="decimal" autoComplete="off" disabled={busy === item.claimId} onChange={(event) => changeQuantity(item.claimId, line.claimLineId, event.target.value)} />
                        <Label htmlFor={`qs-reason-${line.claimLineId}`}>{copy.reductionReason}</Label>
                        <Textarea id={`qs-reason-${line.claimLineId}`} dir="auto" value={reasons[item.claimId]?.[line.claimLineId] ?? ""} maxLength={4000} disabled={busy === item.claimId} onChange={(event) => changeReason(item.claimId, line.claimLineId, event.target.value)} placeholder={copy.reductionReasonHint} />
                        <Label htmlFor={`qs-evidence-${line.claimLineId}`}>{copy.decisionEvidence}</Label>
                        <FileDropInput
                          id={`qs-evidence-${line.claimLineId}`}
                          type="file"
                          accept="application/pdf,image/*"
                          disabled={busy === item.claimId}
                          onChange={(event) => {
                            const file = event.target.files?.[0];
                            if (file) selectEvidenceFile(item, line.claimLineId, file);
                            event.currentTarget.value = "";
                          }}
                        />
                        {evidencePreviewFiles[item.claimId]?.[line.claimLineId]?.map((file, index) => (
                          <div className="space-y-1" key={`${file.name}-${file.size}-${file.lastModified}-${index}`}>
                            <p className="text-xs text-muted-foreground">{copy.selectedEvidenceFile}: <bdi dir="auto">{file.name}</bdi></p>
                            <SiteEvidencePreview
                              file={file}
                              closeLabel={previewCopy.closePreview}
                              downloadLabel={previewCopy.openOrDownloadFile}
                              failedLabel={previewCopy.previewFailed}
                              label={interpolate(previewCopy.evidenceFor, { number: new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(index + 1) })}
                              loadingLabel={previewCopy.previewLoading}
                              previewLabel={previewCopy.previewFile}
                              unsupportedLabel={previewCopy.previewUnsupported}
                            />
                          </div>
                        ))}
                        <p className="text-xs text-muted-foreground">{copy.evidencePinned}: {evidenceIds[item.claimId]?.[line.claimLineId]?.map((id) => <bdi key={id} dir="ltr" className="me-1">{id}</bdi>)}</p>
                      </div>
                      <p>
                        {copy.acceptedSource} <ShortRef id={line.acceptedQuantityRef.recordId} /> · {copy.version}{" "}
                        <bdi dir="ltr">{line.acceptedQuantityRef.businessVersion}</bdi> · {copy.acceptedQuantity}{" "}
                        <bdi dir="ltr">{formatQuantity(line.acceptedQuantity, locale)} {line.unit}</bdi>
                      </p>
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
                    </li>
                    );
                  })}
                </ul>
                <p className="text-muted-foreground text-sm">{copy.decimalHint}</p>
                <Button type="submit" disabled={busy === item.claimId}>{busy === item.claimId ? copy.certifying : copy.certify}</Button>
              </CardContent>
            </Card>
            </form>
          </details>
        );
      })}
      <PaymentMutationStatus message={message} locale={locale} />
    </section>
  );
}
