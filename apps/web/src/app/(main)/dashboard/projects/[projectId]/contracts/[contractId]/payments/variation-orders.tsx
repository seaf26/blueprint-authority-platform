"use client";

import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { StatusBadge, type StatusKey } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
} from "@/components/ui/alert-dialog";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";

type Decision = {
  decisionRole: "re-scope" | "owner-value";
  decision: "approved" | "rejected";
  targetBusinessVersion: number;
  contractBusinessVersion: number;
  rationale: string;
  decidedAt: string;
};

type ProposalVersion = {
  businessVersion: number;
  contractBusinessVersion: number;
  workItem: { id: string; sourceFileVersionId: string; itemCode: string };
  origin: string;
  reason: string;
  changedScope: string;
  estimatedValue: string;
  currency: string;
  timeImpact: string;
  evidenceFileVersionIds: string[];
  decisions: Decision[];
  state: "proposed" | "rejected" | "re-scope-approved" | "owner-value-approved" | "approvals-recorded-work-start-unverified";
  paymentEligibility: "unavailable-work-start-source-not-configured";
};

type History = {
  status: "ready";
  projectId: string;
  contractId: string;
  paymentEligibility: "unavailable-work-start-source-not-configured";
  workItems: { id: string; itemCode: string; description: string }[];
  items: { variationOrderId: string; contractBusinessVersion: number; currentBusinessVersion: number; state: ProposalVersion["state"]; versions: ProposalVersion[] }[];
} | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" };

type Draft = {
  workItemId: string;
  origin: string;
  reason: string;
  changedScope: string;
  estimatedValue: string;
  currency: string;
  timeImpact: string;
  evidenceIds: string;
};

/** Details filled in from a change request the consultant answered "proceed" (spec 344); the person still checks and sends. */
export type VariationPrefill = { from: string; draft: Partial<Draft> };

type Props = {
  contractId: string;
  contractBusinessVersion: number;
  locale: DashboardLocale;
  initial: History;
  prefill?: VariationPrefill | null;
  /** The contract has signed payment rules, so approved variations can be claimed (spec 363, part 4). */
  withRules?: boolean;
  /** The contract's currency, when the reader's role sees money. */
  currency?: string | null;
  /** Approved variations whose value can be paid as written; these can no longer be revised. */
  payableIds?: string[];
};

const PREFILL_NOTE = {
  en: (from: string) => `Filled in from change request ${from}. Check every field before sending; nothing is sent yet.`,
  ar: (from: string) => `تم ملء البيانات من طلب التغيير ${from}. راجع كل الحقول قبل الإرسال؛ لم يُرسل شيء بعد.`,
};

function csrfToken(): string | null {
  return typeof document === "undefined" ? null : document.cookie.match(/(?:^|;\s*)blueprint-csrf=([^;]+)/)?.[1] ?? null;
}

function emptyDraft(currency: string | null = null): Draft {
  return { workItemId: "", origin: "", reason: "", changedScope: "", estimatedValue: "", currency: currency ?? "", timeImpact: "", evidenceIds: "" };
}

type VariationOrderCopy = (typeof dashboardMessages)[DashboardLocale]["workspace"]["payments"]["variationOrders"];

function stateStatus(state: ProposalVersion["state"]): StatusKey {
  if (state === "rejected") return "rejected";
  if (state === "approvals-recorded-work-start-unverified") return "approved";
  return state === "re-scope-approved" || state === "owner-value-approved" ? "in-review" : "pending";
}

function stateCopy(state: ProposalVersion["state"], copy: VariationOrderCopy) {
  return state === "rejected" ? copy.rejected
    : state === "re-scope-approved" ? copy.reScopeApproved
      : state === "owner-value-approved" ? copy.ownerValueApproved
        : state === "approvals-recorded-work-start-unverified" ? copy.workStartUnverified : copy.proposed;
}

export function VariationOrders({ contractId, contractBusinessVersion, locale, initial, prefill, withRules = false, currency = null, payableIds = [] }: Props) {
  const copy = dashboardMessages[locale].workspace.payments.variationOrders;
  const router = useRouter();
  const [history, setHistory] = useState<History>(initial);
  const [draft, setDraft] = useState<Draft>(() => ({ ...emptyDraft(currency), ...(prefill?.draft ?? {}) }));
  const [prefillShown, setPrefillShown] = useState(Boolean(prefill));
  useEffect(() => {
    // Opened from a change request: bring the filled-in proposal into view once the tab has opened.
    if (!prefill) return;
    const timer = window.setTimeout(() => document.getElementById("variation-order-new")?.scrollIntoView({ block: "start" }), 300);
    return () => window.clearTimeout(timer);
  }, [prefill]);
  const [editing, setEditing] = useState<{ variationOrderId: string; version: ProposalVersion } | null>(null);
  const [rationales, setRationales] = useState<Record<string, string>>({});
  const [decisions, setDecisions] = useState<Record<string, "approved" | "rejected">>({});
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState("");
  const [retry, setRetry] = useState<{ key: string; commandId: string } | null>(null);
  const [discardIntent, setDiscardIntent] = useState<
    | { kind: "switch"; variationOrderId: string; version: ProposalVersion }
    | { kind: "cancel" }
    | null
  >(null);
  const { dirtyForms, hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const proposalDirtyKey = editing ? `revision:${editing.variationOrderId}:${editing.version.businessVersion}` : "proposal";

  function updateDraft(patch: Partial<Draft>) {
    markDirty(proposalDirtyKey);
    setDraft((current) => ({ ...current, ...patch }));
  }

  async function refresh() {
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/variation-orders`, { cache: "no-store" });
      const result = await response.json();
      if (response.ok && result.status === "ready") setHistory(result as History);
      else setHistory({ status: response.status === 403 ? "denied" : response.status === 404 ? "inaccessible" : "unavailable" });
    } catch { setHistory({ status: "unavailable" }); }
  }

  async function command(action: "raise" | "revise" | "re-scope" | "owner-value", commandFields: Record<string, unknown>, dirtyKey: string, variationOrderId?: string) {
    const csrf = csrfToken();
    if (!csrf) { setMessage(copy.failed); return; }
    const retryKey = JSON.stringify([action, variationOrderId ?? null, commandFields]);
    const commandId = retry?.key === retryKey ? retry.commandId : crypto.randomUUID();
    const commandBody = { ...commandFields, commandId };
    setWorking(true);
    setMessage("");
    try {
      const path = action === "raise"
        ? `/api/contracts/${encodeURIComponent(contractId)}/variation-orders`
        : `/api/contracts/${encodeURIComponent(contractId)}/variation-orders/${encodeURIComponent(variationOrderId ?? "")}/commands/${action}`;
      const response = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ command: commandBody }),
      });
      const result = await response.json();
      if (!response.ok || (result?.status !== "committed" && result?.status !== "replayed")) {
        setRetry({ key: retryKey, commandId });
        setMessage(response.status === 403 ? copy.deniedAction : response.status === 409 ? copy.conflict : response.status === 422 ? copy.invalid : copy.failed);
        if (response.status === 409) await refresh();
        return;
      }
      setRetry(null);
      clearDirty(dirtyKey);
      setMessage(copy.recorded);
      if (action === "raise" || action === "revise") { setDraft(emptyDraft(currency)); setEditing(null); setPrefillShown(false); }
      await refresh();
      // The card above is drawn on the server: two approvals put the variation on it.
      router.refresh();
    } catch {
      setRetry({ key: retryKey, commandId });
      setMessage(copy.failed);
    } finally { setWorking(false); }
  }

  function proposalPayload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    markDirty(proposalDirtyKey);
    const evidenceFileVersionIds = draft.evidenceIds.split(/[\n,]/).map((value) => value.trim()).filter(Boolean);
    const commandType = editing ? "payments.variation-order.revise" : "payments.variation-order.raise";
    const common = {
      commandType,
      contractBusinessVersion: editing?.version.contractBusinessVersion ?? contractBusinessVersion,
      origin: draft.origin.trim(), reason: draft.reason.trim(),
      changedScope: draft.changedScope.trim(), estimatedValue: draft.estimatedValue.trim(), currency: draft.currency.trim(),
      timeImpact: draft.timeImpact.trim(), evidenceFileVersionIds,
    };
    if (editing) {
      void command("revise", { ...common, target: { recordType: "variation-order", recordId: editing.variationOrderId, businessVersion: editing.version.businessVersion } }, proposalDirtyKey, editing.variationOrderId);
    } else {
      void command("raise", { ...common, workItemId: draft.workItemId.trim() }, proposalDirtyKey);
    }
  }

  function beginRevision(variationOrderId: string, version: ProposalVersion) {
    clearDirty(proposalDirtyKey);
    setEditing({ variationOrderId, version });
    setDraft({ workItemId: version.workItem.id, origin: version.origin, reason: version.reason, changedScope: version.changedScope,
      estimatedValue: version.estimatedValue, currency: version.currency, timeImpact: version.timeImpact, evidenceIds: version.evidenceFileVersionIds.join("\n") });
  }

  function requestRevision(variationOrderId: string, version: ProposalVersion) {
    if (dirtyForms.current.has(proposalDirtyKey)) {
      setDiscardIntent({ kind: "switch", variationOrderId, version });
      return;
    }
    beginRevision(variationOrderId, version);
  }

  function discardRevision() {
    clearDirty(proposalDirtyKey);
    setEditing(null);
    setDraft(emptyDraft(currency));
  }

  function requestCancelRevision() {
    if (dirtyForms.current.has(proposalDirtyKey)) {
      setDiscardIntent({ kind: "cancel" });
      return;
    }
    discardRevision();
  }

  function confirmDiscard() {
    const intent = discardIntent;
    setDiscardIntent(null);
    if (!intent) return;
    if (intent.kind === "switch") beginRevision(intent.variationOrderId, intent.version);
    else discardRevision();
  }

  const denied = history.status === "denied";
  const failed = history.status === "unavailable" || history.status === "inaccessible" || history.status === "unauthenticated";

  return (
    <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>{copy.description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {withRules ? null : <Alert><AlertDescription>{copy.paymentGate}</AlertDescription></Alert>}
        {hasUnsavedChanges ? <p role="status" aria-live="polite" className="text-sm font-medium text-warning">{copy.unsavedChanges}</p> : null}
        {message ? <p role="status" aria-live="polite" className="text-sm text-muted-foreground">{message}</p> : null}
        {failed || denied ? <p role="status" className="text-sm text-muted-foreground">{denied ? copy.denied : copy.unavailable}</p> : null}
        {history.status === "ready" && history.items.length === 0 ? <p className="text-sm text-muted-foreground">{copy.empty}</p> : null}
        {history.status === "ready" ? history.items.map((item) => (
          <section id={`variation-order-${item.variationOrderId}`} key={item.variationOrderId} tabIndex={-1} className="space-y-3 border-t pt-5">
            {item.contractBusinessVersion !== contractBusinessVersion ? <p className="text-sm text-muted-foreground">{copy.priorContractVersion}</p> : null}
            {item.versions.map((version) => {
              const current = item.contractBusinessVersion === contractBusinessVersion
                && version.contractBusinessVersion === contractBusinessVersion
                && version.businessVersion === item.currentBusinessVersion;
              const reDecision = version.decisions.find((decision) => decision.decisionRole === "re-scope");
              const ownerDecision = version.decisions.find((decision) => decision.decisionRole === "owner-value");
              return (
                <Card key={`${item.variationOrderId}:${version.businessVersion}`} className="bg-muted/20">
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <CardTitle className="text-base"><ShortRef id={item.variationOrderId} /> · {copy.version} <bdi dir="ltr">{version.businessVersion}</bdi></CardTitle>
                      <StatusBadge locale={locale} status={stateStatus(version.state)}>{stateCopy(version.state, copy)}</StatusBadge>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4 text-sm">
                    <dl className="grid gap-3 sm:grid-cols-2">
                      <Fact label={copy.workItem} value={<><bdi dir="ltr">{version.workItem.itemCode}</bdi> · <bdi dir="ltr">{version.workItem.id}</bdi></>} />
                      <Fact label={copy.origin} value={version.origin} />
                      <Fact label={copy.reason} value={version.reason} />
                      <Fact label={copy.changedScope} value={version.changedScope} />
                      <Fact label={copy.estimatedValue} value={<><bdi dir="ltr">{version.estimatedValue}</bdi> <bdi dir="ltr">{version.currency}</bdi></>} />
                      <Fact label={copy.timeImpact} value={version.timeImpact} />
                    </dl>
                    <div>
                      <p className="font-medium">{copy.evidenceIds}</p>
                      <ul className="mt-1 list-inside list-disc text-muted-foreground">{version.evidenceFileVersionIds.map((id) => <li key={id}><bdi dir="ltr">{id}</bdi></li>)}</ul>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <DecisionSummary title={copy.scopeDecision} value={reDecision ? `${reDecision.decision === "approved" ? copy.approve : copy.reject} · ${reDecision.rationale}` : copy.proposed} />
                      <DecisionSummary title={copy.valueDecision} value={ownerDecision ? `${ownerDecision.decision === "approved" ? copy.approve : copy.reject} · ${ownerDecision.rationale}` : copy.proposed} />
                    </div>
                    {version.state === "approvals-recorded-work-start-unverified" ? <Alert><AlertDescription>{copy.approvalsRecorded}</AlertDescription></Alert> : null}
                    {current ? (
                      <div className="grid gap-4 border-t pt-4 lg:grid-cols-3">
                        {(["re-scope", "owner-value"] as const).map((role) => {
                          const existing = role === "re-scope" ? reDecision : ownerDecision;
                          if (existing) return null;
                          const title = role === "re-scope" ? copy.scopeDecision : copy.valueDecision;
                          const key = `${item.variationOrderId}:${version.businessVersion}:${role}`;
                          return (
                            <form key={role} className="space-y-2" onSubmit={(event) => {
                              event.preventDefault();
                              const dirtyKey = `decision:${item.variationOrderId}:${version.businessVersion}:${role}`;
                              markDirty(dirtyKey);
                              const commandType = role === "re-scope" ? "payments.variation-order.re-scope-decision" : "payments.variation-order.owner-value-decision";
                              void command(role, {
                                commandType, contractBusinessVersion: version.contractBusinessVersion,
                                target: { recordType: "variation-order", recordId: item.variationOrderId, businessVersion: version.businessVersion },
                                decision: decisions[key] ?? "approved", rationale: rationales[key]?.trim() ?? "",
                              }, dirtyKey, item.variationOrderId);
                            }}>
                              <Label>{title}</Label>
                              <Textarea required maxLength={4000} disabled={working} value={rationales[key] ?? ""} onChange={(event) => {
                                markDirty(`decision:${item.variationOrderId}:${version.businessVersion}:${role}`);
                                setRationales((current) => ({ ...current, [key]: event.target.value }));
                              }} placeholder={copy.rationale} />
                              <div className="flex flex-wrap gap-2">
                                <Button type="button" size="sm" disabled={working} variant={(decisions[key] ?? "approved") === "approved" ? "default" : "outline"} onClick={() => {
                                  markDirty(`decision:${item.variationOrderId}:${version.businessVersion}:${role}`);
                                  setDecisions((current) => ({ ...current, [key]: "approved" }));
                                }}>{copy.approve}</Button>
                                <Button type="button" size="sm" disabled={working} variant={decisions[key] === "rejected" ? "destructive" : "outline"} onClick={() => {
                                  markDirty(`decision:${item.variationOrderId}:${version.businessVersion}:${role}`);
                                  setDecisions((current) => ({ ...current, [key]: "rejected" }));
                                }}>{copy.reject}</Button>
                                <Button type="submit" size="sm" disabled={working}>{working ? copy.saving : copy.recordDecision}</Button>
                              </div>
                            </form>
                          );
                        })}
                        {version.state === "approvals-recorded-work-start-unverified" && payableIds.includes(item.variationOrderId) ? null : (
                          <Button type="button" variant="outline" disabled={working} onClick={() => {
                            requestRevision(item.variationOrderId, version);
                          }}>{copy.revise}</Button>
                        )}
                      </div>
                    ) : null}
                  </CardContent>
                </Card>
              );
            })}
          </section>
        )) : null}
        {history.status === "ready" && !denied ? (
          <form id="variation-order-new" className="space-y-4 border-t pt-5" onSubmit={proposalPayload}>
            <h3 className="font-semibold">{editing ? copy.revise : copy.proposalTitle}</h3>
            {prefill && prefillShown && !editing ? (
              <Alert>
                <AlertDescription>{PREFILL_NOTE[locale](prefill.from)}</AlertDescription>
              </Alert>
            ) : null}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="variation-work-item">{copy.workItemId}</Label>
                <select id="variation-work-item" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={draft.workItemId} onChange={(event) => updateDraft({ workItemId: event.target.value })} required disabled={working || editing !== null || history.workItems.length === 0}>
                  <option value="">{history.workItems.length === 0 ? copy.noWorkItems : copy.selectWorkItem}</option>
                  {history.workItems.map((workItem) => <option key={workItem.id} value={workItem.id}>{workItem.itemCode} · {oneLanguage(workItem.description, locale)}</option>)}
                </select>
                {editing ? <p className="text-xs text-muted-foreground">{copy.workItemPinned}</p> : null}
                {history.workItems.length === 0 ? <p className="text-xs text-muted-foreground">{copy.noWorkItems}</p> : null}
              </div>
              <Field label={copy.origin} value={draft.origin} onChange={(origin) => updateDraft({ origin })} required disabled={working} />
              <Field label={copy.estimatedValue} value={draft.estimatedValue} onChange={(estimatedValue) => updateDraft({ estimatedValue })} required inputMode="decimal" disabled={working} />
              <Field label={copy.currency} value={draft.currency} onChange={(currency) => updateDraft({ currency })} required disabled={working} />
              {withRules ? (
                <p className="text-xs text-muted-foreground sm:col-span-2">{copy.valueRule.replace("{currency}", currency ? ` (${currency})` : "")}</p>
              ) : null}
              <Field label={copy.timeImpact} value={draft.timeImpact} onChange={(timeImpact) => updateDraft({ timeImpact })} required disabled={working} />
              <div className="space-y-2 sm:col-span-2">
                <Label>{copy.reason}</Label><Textarea required maxLength={4000} disabled={working} value={draft.reason} onChange={(event) => updateDraft({ reason: event.target.value })} />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label>{copy.changedScope}</Label><Textarea required maxLength={8000} disabled={working} value={draft.changedScope} onChange={(event) => updateDraft({ changedScope: event.target.value })} />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label>{copy.evidenceIds}</Label><Textarea required dir="ltr" disabled={working} value={draft.evidenceIds} onChange={(event) => updateDraft({ evidenceIds: event.target.value })} placeholder="UUID" />
                <p className="text-xs text-muted-foreground">{copy.evidenceHint}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={working || history.workItems.length === 0}>{working ? copy.saving : editing ? copy.revise : copy.submit}</Button>
              {editing ? <Button type="button" variant="outline" disabled={working} onClick={requestCancelRevision}>{copy.cancel}</Button> : null}
            </div>
          </form>
        ) : null}
        <AlertDialog open={discardIntent !== null} onOpenChange={(open) => { if (!open) setDiscardIntent(null); }}>
          <AlertDialogContent lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
            <AlertDialogHeader>
              <AlertDialogTitle>{copy.discardUnsavedTitle}</AlertDialogTitle>
              <AlertDialogDescription>
                {discardIntent?.kind === "switch" ? copy.replaceUnsavedConfirm : copy.discardUnsavedConfirm}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{copy.keepEditing}</AlertDialogCancel>
              <AlertDialogAction variant="destructive" disabled={working} onClick={confirmDiscard}>
                {copy.discardUnsavedAction}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </CardContent>
    </Card>
  );
}

function Field({ label, value, onChange, required = false, disabled = false, inputMode }: { label: string; value: string; onChange: (value: string) => void; required?: boolean; disabled?: boolean; inputMode?: "decimal" }) {
  const id = `variation-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label><Input id={id} value={value} onChange={(event) => onChange(event.target.value)} required={required} disabled={disabled} inputMode={inputMode} /></div>;
}

function Fact({ label, value }: { label: string; value: ReactNode }) {
  return <div className="min-w-0"><dt className="text-muted-foreground">{label}</dt><dd className="mt-1 break-words"><bdi dir="auto">{value}</bdi></dd></div>;
}

function DecisionSummary({ title, value }: { title: string; value: string }) {
  return <div className="rounded-md border p-3"><p className="font-medium">{title}</p><p className="mt-1 text-muted-foreground"><bdi dir="auto">{value}</bdi></p></div>;
}
