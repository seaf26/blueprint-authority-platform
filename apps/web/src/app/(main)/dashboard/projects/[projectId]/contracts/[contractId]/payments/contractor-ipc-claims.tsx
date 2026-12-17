"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useCanOpenSiteInspections } from "@/app/(main)/dashboard/_components/viewer-access";

import { ReceiptText } from "lucide-react";

import { BlockerHelp } from "@/components/blocker-help";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ShortRef } from "@/components/short-ref";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { executionBlockerCopy } from "@/lib/i18n/execution-blocker-copy";
import { formatQuantity } from "@/lib/i18n/quantity.mjs";
import { isQuantityWithinAvailable } from "@/lib/payments/quantity-decimal.mjs";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import type { PaymentIpcClaimDraft, PaymentIpcClaimOption } from "@/server/auth/dashboard-data.mjs";

type OptionsResponse = { status: string; items?: PaymentIpcClaimOption[] };
type FormLine = { acceptedQuantityId: string; acceptedQuantityBusinessVersion: number; claimedQuantity: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DECIMAL = /^(?:0|[1-9][0-9]{0,20})(?:\.[0-9]{1,9})?$/;

function canonicalQuantity(value: string) {
  const [whole, fraction = ""] = value.trim().split(".");
  return `${whole}.${fraction.padEnd(9, "0")}`;
}

function csrf() {
  return document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1] ?? "";
}

export function ContractorIpcClaims({ contractId, locale, projectId }: { contractId: string; locale: DashboardLocale; projectId: string }) {
  const canOpenInspections = useCanOpenSiteInspections();
  const copy = dashboardMessages[locale].workspace.payments.contractor;
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const [state, setState] = useState<"loading" | "ready" | "hidden" | "unavailable">("loading");
  const [items, setItems] = useState<PaymentIpcClaimOption[]>([]);
  const [savedDrafts, setSavedDrafts] = useState<PaymentIpcClaimDraft[]>([]);
  const [draftLoadState, setDraftLoadState] = useState<"loading" | "ready" | "unavailable">("loading");
  const [selectedWorkItemRef, setSelectedWorkItemRef] = useState("");
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [revisionOf, setRevisionOf] = useState<{ claimId: string; businessVersion: number } | null>(null);
  const [subscriptionRequired, setSubscriptionRequired] = useState(false);
  // Owner rule 17 Dec 2026: a refused claim says why in plain words. These reasons are the contractor's own to fix
  // (quantities, items, grades, their subscription), so nobody else is told.
  const [claimBlocker, setClaimBlocker] = useState<string | null>(null);
  const blockerCopy = executionBlockerCopy[locale];
  const [submitting, setSubmitting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [dirtyWorkItems, setDirtyWorkItems] = useState<string[]>([]);
  const selectedWorkItemRefRef = useRef("");
  const [discardOpen, setDiscardOpen] = useState(false);
  const command = useRef<{ fingerprint: string; id: string } | null>(null);
  const saveCommand = useRef<{ fingerprint: string; id: string } | null>(null);
  const discardCommand = useRef<{ draftId: string; version: number; id: string } | null>(null);
  const hasDraft = Object.values(quantities).some((value) => value.trim() !== "");

  const refresh = useCallback(async (alive?: () => boolean) => {
    try {
      const [response, draftResponse] = await Promise.all([
        fetch(`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-claim-options`, { cache: "no-store" }).catch(() => null),
        fetch(`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-claim-drafts`, { cache: "no-store" }).catch(() => null),
      ]);
      const body = (await response?.json().catch(() => null)) as OptionsResponse | null;
      const draftBody = (await draftResponse?.json().catch(() => null)) as { status?: string; items?: PaymentIpcClaimDraft[] } | null;
      if (alive && !alive()) return;
      if (!response) return setState("unavailable");
      if ([401, 403, 404].includes(response.status)) return setState("hidden");
      if (!response.ok || !Array.isArray(body?.items)) return setState("unavailable");
      setItems(body.items);
      const drafts = draftBody && Array.isArray(draftBody.items) ? draftBody.items : [];
      const draftsReady = Boolean(draftResponse?.ok && draftBody?.status === "ready" && Array.isArray(draftBody?.items));
      setDraftLoadState(draftsReady ? "ready" : "unavailable");
      setSavedDrafts(draftsReady ? drafts : []);
      const firstWorkItem = body.items[0]?.workItemRef ?? "";
      const currentSelection = selectedWorkItemRefRef.current;
      const activeWorkItem = body.items.some((item) => item.workItemRef === currentSelection) ? currentSelection : firstWorkItem;
      selectedWorkItemRefRef.current = activeWorkItem;
      setSelectedWorkItemRef(activeWorkItem);
      if (draftsReady) {
        const restoredDraft = drafts.find((draft) => draft.workItemId === activeWorkItem && draft.state === "active");
        if (restoredDraft) {
          setQuantities(Object.fromEntries(restoredDraft.lines.map((line) => [line.acceptedQuantityId, line.claimedQuantity])));
          setDirtyWorkItems([]);
        }
      }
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

  useEffect(() => {
    const selectRevision = (event: Event) => {
      const value = (event as CustomEvent<unknown>).detail;
      if (!value || typeof value !== "object") return;
      const candidate = value as { claimId?: unknown; businessVersion?: unknown };
      if (typeof candidate.claimId !== "string" || !UUID.test(candidate.claimId) || !Number.isSafeInteger(candidate.businessVersion) || Number(candidate.businessVersion) < 1) return;
      setRevisionOf({ claimId: candidate.claimId, businessVersion: Number(candidate.businessVersion) });
      setMessage("");
      setClaimBlocker(null);
      document.getElementById("contractor-ipc-claims-title")?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    };
    window.addEventListener("payment-ipc-claim-revision:select", selectRevision);
    return () => window.removeEventListener("payment-ipc-claim-revision:select", selectRevision);
  }, []);

  const updateQuantity = (itemId: string, value: string) => {
    markDirty(`contractor-ipc:${selectedWorkItemRef}`);
    setQuantities((current) => ({ ...current, [itemId]: value }));
    setDirtyWorkItems((current) => current.includes(selectedWorkItemRef) ? current : [...current, selectedWorkItemRef]);
    command.current = null;
    saveCommand.current = null;
    setMessage("");
    setClaimBlocker(null);
  };

  const workItems = [...new Map(items.map((item) => [item.workItemRef, { id: item.workItemRef, code: item.workItemCode, unit: item.unit }])).values()];
  const visibleItems = items.filter((item) => item.workItemRef === selectedWorkItemRef);
  const selectedSavedDraft = savedDrafts.find((draft) => draft.workItemId === selectedWorkItemRef);
  const activeSavedDraft = selectedSavedDraft?.state === "active" ? selectedSavedDraft : undefined;
  const unsavedEdits = dirtyWorkItems.includes(selectedWorkItemRef);

  function currentLines() {
    return visibleItems.flatMap((item) => {
      const entered = quantities[item.acceptedQuantityRef.recordId]?.trim() ?? "";
      return entered && !/^0(?:\.0{1,9})?$/.test(entered) && DECIMAL.test(entered)
        ? [{ acceptedQuantityId: item.acceptedQuantityRef.recordId, acceptedQuantityBusinessVersion: item.acceptedQuantityRef.businessVersion, claimedQuantity: canonicalQuantity(entered) }]
        : [];
    }).sort((a, b) => a.acceptedQuantityId.localeCompare(b.acceptedQuantityId));
  }

  function draftMatchesCurrent() {
    if (!activeSavedDraft || unsavedEdits) return false;
    const current = currentLines();
    const saved = [...activeSavedDraft.lines].sort((a, b) => a.acceptedQuantityId.localeCompare(b.acceptedQuantityId));
    return JSON.stringify(current) === JSON.stringify(saved);
  }

  async function saveDraft() {
    if (draftLoadState !== "ready" || saving || submitting || !UUID.test(selectedWorkItemRef)) {
      setMessage(copy.draftSaveRequired);
      return;
    }
    const lines = currentLines();
    if (lines.length === 0 || visibleItems.some((item) => {
      const entered = quantities[item.acceptedQuantityRef.recordId]?.trim() ?? "";
      return entered !== "" && (!DECIMAL.test(entered) || !isQuantityWithinAvailable(canonicalQuantity(entered), item.remainingClaimableQuantity));
    })) {
      setMessage(lines.length === 0 ? copy.invalid : copy.exceeds);
      return;
    }
    const fingerprint = JSON.stringify({ workItemId: selectedWorkItemRef, expectedVersion: selectedSavedDraft?.businessVersion ?? 0, lines });
    if (!saveCommand.current || saveCommand.current.fingerprint !== fingerprint) saveCommand.current = { fingerprint, id: crypto.randomUUID() };
    setSaving(true);
    setMessage("");
    setClaimBlocker(null);
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-claim-drafts/${encodeURIComponent(selectedWorkItemRef)}`, {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf(), "Idempotency-Key": saveCommand.current.id },
        body: JSON.stringify({ expectedVersion: selectedSavedDraft?.businessVersion ?? 0, lines }),
      });
      const body = (await response.json().catch(() => null)) as { status?: string; draft?: PaymentIpcClaimDraft } | null;
      if (response.status === 409) {
        saveCommand.current = null;
        setMessage(copy.draftConflict);
      } else if (response.status === 403 && body?.status === "subscription-required") {
        setSubscriptionRequired(true);
        setMessage(copy.subscriptionRequired);
      } else if ([401, 403, 404].includes(response.status)) {
        setMessage(copy.contractUnavailable);
      } else if (!response.ok || !["saved", "replayed"].includes(body?.status ?? "") || !body?.draft) {
        setMessage(copy.draftSaveUnconfirmed);
      } else {
        saveCommand.current = null;
        clearDirty(`contractor-ipc:${selectedWorkItemRef}`);
        setSavedDrafts((current) => [...current.filter((draft) => draft.workItemId !== body.draft!.workItemId), body.draft!]);
        setQuantities((current) => ({ ...current, ...Object.fromEntries(lines.map((line) => [line.acceptedQuantityId, line.claimedQuantity])) }));
        setDirtyWorkItems((current) => current.filter((workItemId) => workItemId !== selectedWorkItemRef));
        setMessage(copy.draftSaved);
      }
    } catch {
      setMessage(copy.draftSaveUnconfirmed);
    } finally {
      setSaving(false);
    }
  }

  async function discardDraft() {
    if (!activeSavedDraft) {
      setQuantities((current) => {
        const next = { ...current };
        for (const item of visibleItems) delete next[item.acceptedQuantityRef.recordId];
        return next;
      });
      clearDirty(`contractor-ipc:${selectedWorkItemRef}`);
      setDirtyWorkItems((current) => current.filter((workItemId) => workItemId !== selectedWorkItemRef));
      command.current = null;
      setMessage("");
      setClaimBlocker(null);
      setDiscardOpen(false);
      return;
    }
    const draft = activeSavedDraft;
    if (!discardCommand.current || discardCommand.current.draftId !== draft.draftId || discardCommand.current.version !== draft.businessVersion) {
      discardCommand.current = { draftId: draft.draftId, version: draft.businessVersion, id: crypto.randomUUID() };
    }
    setDiscarding(true);
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-claim-drafts/${encodeURIComponent(selectedWorkItemRef)}/discard`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf(), "Idempotency-Key": discardCommand.current.id },
        body: JSON.stringify({ expectedVersion: draft.businessVersion }),
      });
      const body = (await response.json().catch(() => null)) as { status?: string; draft?: PaymentIpcClaimDraft } | null;
      if (response.status === 409) {
        discardCommand.current = null;
        setMessage(copy.draftConflict);
      } else if (!response.ok || body?.status !== "discarded" || !body.draft) {
        setMessage(copy.draftSaveUnconfirmed);
      } else {
        discardCommand.current = null;
        clearDirty(`contractor-ipc:${selectedWorkItemRef}`);
        setSavedDrafts((current) => [...current.filter((item) => item.workItemId !== body.draft!.workItemId), body.draft!]);
        setQuantities((current) => {
          const next = { ...current };
          for (const item of visibleItems) delete next[item.acceptedQuantityRef.recordId];
          return next;
        });
        setDirtyWorkItems((current) => current.filter((workItemId) => workItemId !== selectedWorkItemRef));
        command.current = null;
        setMessage(copy.draftDiscarded);
        setDiscardOpen(false);
      }
    } catch {
      setMessage(copy.draftSaveUnconfirmed);
    } finally {
      setDiscarding(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (draftLoadState !== "ready" || !draftMatchesCurrent()) {
      setMessage(copy.draftSaveRequired);
      return;
    }
    const lines: FormLine[] = visibleItems.flatMap((item) => {
      const claimedQuantity = quantities[item.acceptedQuantityRef.recordId]?.trim() ?? "";
      return claimedQuantity && !/^0(?:\.0{1,9})?$/.test(claimedQuantity)
        ? [{ acceptedQuantityId: item.acceptedQuantityRef.recordId, acceptedQuantityBusinessVersion: item.acceptedQuantityRef.businessVersion, claimedQuantity: canonicalQuantity(claimedQuantity) }]
        : [];
    });
    if (lines.length === 0 || lines.some((line) => !DECIMAL.test(line.claimedQuantity))) {
      setMessage(copy.invalid);
      return;
    }
    const exceedsAvailable = visibleItems.some((item) => {
      const claimedQuantity = quantities[item.acceptedQuantityRef.recordId]?.trim() ?? "";
      return claimedQuantity !== "" && !isQuantityWithinAvailable(claimedQuantity, item.remainingClaimableQuantity);
    });
    if (exceedsAvailable) {
      setMessage(copy.exceeds);
      return;
    }
    const fingerprint = JSON.stringify({ draftId: activeSavedDraft!.draftId, draftVersion: activeSavedDraft!.businessVersion, revisionOf, lines });
    if (!command.current || command.current.fingerprint !== fingerprint) command.current = { fingerprint, id: crypto.randomUUID() };
    setSubmitting(true);
    setMessage("");
    setSubscriptionRequired(false);
    setClaimBlocker(null);
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-claims`, {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": csrf(),
          "Idempotency-Key": command.current.id,
        },
        body: JSON.stringify({ commandId: command.current.id, draftId: activeSavedDraft!.draftId, draftBusinessVersion: activeSavedDraft!.businessVersion,
          ...(revisionOf ? { revisesClaimId: revisionOf.claimId, expectedRevisionBusinessVersion: revisionOf.businessVersion } : {}), lines }),
      });
      const body = (await response.json().catch(() => null)) as { status?: string } | null;
      if (response.status === 403 && body?.status === "subscription-required") {
        setSubscriptionRequired(true);
        setClaimBlocker(blockerCopy.claimSubscriptionRequired);
      } else if (response.status === 401 || response.status === 403 || response.status === 404) {
        setMessage(copy.contractUnavailable);
      } else if (response.status === 409) {
        command.current = null;
        setMessage(copy.conflict);
      } else if (response.status === 422) {
        command.current = null;
        if (body?.status === "quantity-exceeded") setClaimBlocker(blockerCopy.claimQuantityExceeded);
        else if (body?.status === "work-item-mismatch") setClaimBlocker(blockerCopy.claimWorkItemMismatch);
        else if (body?.status === "grade-not-claimable") setClaimBlocker(blockerCopy.claimGradeNotClaimable);
        else setMessage(copy.blocked);
      } else if (!response.ok || !["submitted", "replayed"].includes(body?.status ?? "")) {
        setMessage(copy.unconfirmed);
      } else {
        command.current = null;
        clearDirty(`contractor-ipc:${selectedWorkItemRef}`);
        setQuantities((current) => {
          const next = { ...current };
          for (const line of lines) delete next[line.acceptedQuantityId];
          return next;
        });
        setSavedDrafts((current) => current.filter((draft) => draft.workItemId !== selectedWorkItemRef));
        setDirtyWorkItems((current) => current.filter((workItemId) => workItemId !== selectedWorkItemRef));
        setRevisionOf(null);
        setMessage(copy.submitted);
        await refresh();
        window.dispatchEvent(new Event("payment-ipc-claim-history:refresh"));
      }
    } catch {
      setMessage(copy.unconfirmed);
    } finally {
      setSubmitting(false);
    }
  }

  // Sections this account cannot use stay out of the way; only an access change during an action is explained.
  if (state === "hidden") return message ? <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status">{message}</p> : null;
  if (state === "loading") return <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status">{copy.loading}</p>;
  if (state === "unavailable") return <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status">{copy.unavailable}</p>;
  if (items.length === 0) return <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}><EmptyState icon={ReceiptText} title={copy.empty} /></div>;

  return (
    <form lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} onSubmit={submit} className="flex flex-col gap-4" aria-labelledby="contractor-ipc-claims-title">
      <div>
        <h2 id="contractor-ipc-claims-title" className="text-xl font-semibold tracking-tight">{copy.title}</h2>
        <p className="text-muted-foreground text-sm">{copy.description}</p>
      </div>
      {hasUnsavedChanges ? <Alert role="status"><AlertDescription>{copy.unsavedDraftChanges}</AlertDescription></Alert> : null}
      {revisionOf ? <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-warning/30 bg-warning-bg p-3 text-sm">
        <p>{copy.revisionSelected} <ShortRef id={revisionOf.claimId} /> · {copy.version} <bdi dir="ltr">{revisionOf.businessVersion}</bdi></p>
        <Button type="button" variant="outline" size="sm" onClick={() => setRevisionOf(null)}>{copy.cancelRevision}</Button>
      </div> : null}
      {workItems.length > 1 ? (
        <div className="max-w-md space-y-2">
          <Label htmlFor="claim-work-item">{copy.workItem}</Label>
          <Select disabled={saving || submitting || discarding} value={selectedWorkItemRef} onValueChange={(value) => {
            selectedWorkItemRefRef.current = value;
            setSelectedWorkItemRef(value);
            const saved = savedDrafts.find((draft) => draft.workItemId === value && draft.state === "active");
            if (saved && !dirtyWorkItems.includes(value)) setQuantities((current) => ({ ...current, ...Object.fromEntries(saved.lines.map((line) => [line.acceptedQuantityId, line.claimedQuantity])) }));
            command.current = null;
            setMessage("");
            setClaimBlocker(null);
          }}>
            <SelectTrigger id="claim-work-item" className="w-full"><SelectValue placeholder={copy.chooseWorkItem} /></SelectTrigger>
            <SelectContent>
              {workItems.map((item) => <SelectItem key={item.id} value={item.id}><bdi dir="ltr">{item.code}</bdi> · <bdi dir="auto">{item.unit}</bdi></SelectItem>)}
            </SelectContent>
          </Select>
          <p className="text-muted-foreground text-sm">{copy.oneClaimPerItem}</p>
        </div>
      ) : null}
      {visibleItems.map((item) => {
        const id = item.acceptedQuantityRef.recordId;
        const enteredQuantity = quantities[id]?.trim() ?? "";
        const exceedsAvailable = enteredQuantity !== ""
          && DECIMAL.test(enteredQuantity)
          && !isQuantityWithinAvailable(enteredQuantity, item.remainingClaimableQuantity);
        return (
          <Card key={id}>
            <CardHeader>
              <CardTitle className="text-base"><bdi dir="ltr">{item.workItemCode}</bdi> · {copy.grade.replace("{grade}", item.grade)}</CardTitle>
              <CardDescription>
                <bdi dir="auto">{copy.accepted.replace("{quantity}", formatQuantity(item.acceptedQuantity, locale)).replace("{unit}", item.unit)}</bdi> ·{" "}
                <bdi dir="auto">{copy.alreadyClaimed.replace("{quantity}", formatQuantity(item.alreadyClaimedQuantity, locale)).replace("{unit}", item.unit)}</bdi> ·{" "}
                <bdi dir="auto">{copy.available.replace("{quantity}", formatQuantity(item.remainingClaimableQuantity, locale)).replace("{unit}", item.unit)}</bdi>
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {item.conditions.map((condition) => (
                <div key={`${id}-${condition.description}`} className="rounded-md border p-3 text-sm">
                  <p>{copy.gradeBCondition}: <bdi dir="auto">{condition.description}</bdi> ({copy.open})</p>
                  <p className="mt-1 text-muted-foreground">{copy.conditionResponsibleCompany}: <ShortRef id={condition.responsibleCompanyId} /></p>
                  {canOpenInspections ? <Link
                    className="mt-2 inline-block text-primary underline underline-offset-4"
                    href={`/dashboard/site/inspections/${encodeURIComponent(item.inspectionRef.recordId)}?contractId=${encodeURIComponent(contractId)}&projectId=${encodeURIComponent(projectId)}`}
                  >
                    {copy.siteFollowUp}
                  </Link> : null}
                </div>
              ))}
              <div className="max-w-xs space-y-2">
                <Label htmlFor={`claim-${id}`}>
                  {copy.claimQuantity} (<bdi dir="auto">{item.unit}</bdi>)
                </Label>
                <Input
                  id={`claim-${id}`}
                  type="text"
                  inputMode="decimal"
                  dir="ltr"
                  autoComplete="off"
                  disabled={saving || submitting || discarding}
                  placeholder={copy.leaveBlank}
                  value={quantities[id] ?? ""}
                  onChange={(event) => updateQuantity(id, event.target.value)}
                />
                {exceedsAvailable ? (
                  <p className="text-destructive text-sm" role="alert">{copy.exceeds}</p>
                ) : null}
              </div>
            </CardContent>
          </Card>
        );
      })}
      {message ? (
        <p lang={locale} dir="auto" role="status" className="text-sm">
          {message}
        </p>
      ) : null}
      {claimBlocker ? <BlockerHelp projectId={projectId} blockers={[{ reason: claimBlocker }]} title={blockerCopy.claimTitle} /> : null}
      {/* subscriptionRequired: the company admin renews on the Billing page; the link stays for them. */}
      {subscriptionRequired ? (
        <p className="text-sm">
          <Link href="/dashboard/billing" className="text-primary underline underline-offset-4">{copy.billingLink}</Link>
        </p>
      ) : null}
      {draftLoadState === "loading" ? <p className="text-muted-foreground text-sm" role="status">{copy.draftLoading}</p> : null}
      {draftLoadState === "unavailable" ? <p className="text-destructive text-sm" role="alert">{copy.draftUnavailable}</p> : null}
      {activeSavedDraft && !unsavedEdits ? <p className="text-muted-foreground text-sm" role="status">{copy.draftOnServer}</p> : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" onClick={() => void saveDraft()} disabled={saving || submitting || discarding || draftLoadState !== "ready" || !hasDraft}>
          {saving ? copy.draftSaving : copy.draftSave}
        </Button>
        <Button type="submit" disabled={submitting || saving || discarding || !draftMatchesCurrent()}>
          {submitting ? copy.submitting : copy.submit}
        </Button>
        {hasDraft || activeSavedDraft ? (
          <AlertDialog open={discardOpen} onOpenChange={setDiscardOpen}>
            <AlertDialogTrigger asChild>
              <Button type="button" variant="outline" disabled={submitting || saving || discarding}>{copy.discardDraft}</Button>
            </AlertDialogTrigger>
            <AlertDialogContent lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
              <AlertDialogHeader>
                <AlertDialogTitle>{copy.discardDraftTitle}</AlertDialogTitle>
                <AlertDialogDescription>{copy.discardDraftDescription}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{copy.keepDraft}</AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  disabled={submitting || saving || discarding}
                  onClick={(event) => {
                    event.preventDefault();
                    void discardDraft();
                  }}
                >
                  {discarding ? copy.draftSaving : copy.discardDraft}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        ) : null}
      </div>
    </form>
  );
}
