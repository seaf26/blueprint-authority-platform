"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";

type Ref = { recordType?: string; recordId: string; businessVersion: number };
type Action = {
  ref: Ref;
  action: string;
  decisionLevel: string | null;
  outcome: string | null;
  isFinal: boolean;
  dependentInspectionRef: Ref | null;
};
type Copy = (typeof dashboardMessages)[DashboardLocale]["siteInspection"]["dispute"];

function csrfToken() {
  const cookie = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("blueprint-csrf="));
  if (!cookie) return null;
  try {
    return decodeURIComponent(cookie.slice("blueprint-csrf=".length));
  } catch {
    return null;
  }
}

export function SiteGradeDisputeActions({
  actions,
  allowed,
  dependentInspections,
  contractId,
  copy,
  decisionRef,
  disputeRef,
  evidenceIds,
  locale,
}: {
  actions: Action[];
  allowed: { review: boolean; escalate: boolean; decide: boolean; release: boolean };
  dependentInspections: Array<{ ref: Ref; state: string }>;
  contractId: string;
  copy: Copy;
  decisionRef: Ref;
  disputeRef: Ref;
  evidenceIds: string[];
  locale: DashboardLocale;
}) {
  const latestReview = [...actions].reverse().find((item) => item.action === "decision" && item.decisionLevel === "re");
  const escalation = actions.find((item) => item.action === "escalate");
  const final = actions.find((item) => item.action === "decision" && item.isFinal);
  const releasedIds = new Set(
    actions.filter((item) => item.action === "release").map((item) => item.dependentInspectionRef?.recordId),
  );
  const steps: Array<{
    action: "review" | "escalate" | "decide" | "release";
    source: Ref;
    outcome?: "upheld" | "overturned";
    child?: Ref;
  }> = [];
  if (allowed.review && !latestReview) steps.push({ action: "review", source: decisionRef });
  if (allowed.escalate && latestReview?.outcome === "upheld" && !escalation)
    steps.push({ action: "escalate", source: latestReview.ref });
  if (allowed.decide && escalation && !final) steps.push({ action: "decide", source: escalation.ref });
  if (allowed.release && final) {
    for (const child of dependentInspections)
      if (!releasedIds.has(child.ref.recordId)) steps.push({ action: "release", source: final.ref, child: child.ref });
  }

  return (
    <section aria-label={copy.actionsTitle} className="grid gap-3" dir={locale === "ar" ? "rtl" : "ltr"} lang={locale}>
      <h3 className="font-medium">{copy.actionsTitle}</h3>
      {steps.map((step) => (
        <DisputeActionForm
          key={`${step.action}:${step.child?.recordId ?? ""}`}
          action={step.action}
          child={step.child}
          contractId={contractId}
          copy={copy}
          disputeRef={disputeRef}
          evidenceIds={evidenceIds}
          source={step.source}
        />
      ))}
      {steps.length === 0 ? <p className="text-muted-foreground text-sm">{copy.noAvailableActions}</p> : null}
    </section>
  );
}

function DisputeActionForm({
  action,
  child,
  contractId,
  copy,
  disputeRef,
  evidenceIds,
  source,
}: {
  action: "review" | "escalate" | "decide" | "release";
  child?: Ref;
  contractId: string;
  copy: Copy;
  disputeRef: Ref;
  evidenceIds: string[];
  source: Ref;
}) {
  const commandId = useRef("");
  const guardKey = `site-dispute:${action}:${child?.recordId ?? ""}`;
  const { markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const [reason, setReason] = useState("");
  const [outcome, setOutcome] = useState<"" | "upheld" | "overturned">("");
  const [selectedEvidence, setSelectedEvidence] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [locked, setLocked] = useState(false);
  const [message, setMessage] = useState("");
  const evidenceRequired = action === "review" || action === "decide";
  const hasUnsavedEdits = Boolean(reason.trim()) || selectedEvidence.length > 0 ||
    (evidenceRequired && outcome !== "");
  useEffect(() => {
    if (hasUnsavedEdits) markDirty(guardKey);
    else clearDirty(guardKey);
  }, [clearDirty, guardKey, hasUnsavedEdits, markDirty]);
  const title =
    copy[
      action === "review"
        ? "review"
        : action === "escalate"
          ? "escalation"
          : action === "decide"
            ? "finalDecision"
            : "release"
    ];

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const csrf = csrfToken();
    if (!csrf) return setMessage(copy.missingCsrf);
    if (!reason.trim() || (evidenceRequired && (selectedEvidence.length === 0 || !outcome))) return setMessage(copy.invalidAction);
    commandId.current ||= crypto.randomUUID();
    setPending(true);
    setMessage("");
    const payload: Record<string, unknown> = {
      target: disputeRef,
      sourceRef: {
        recordType: source.recordType ?? "site-grade-dispute-action",
        recordId: source.recordId,
        businessVersion: source.businessVersion,
      },
      reason: reason.trim(),
      evidenceFileVersionIds: selectedEvidence,
    };
    if (action === "review" || action === "decide") payload.outcome = outcome;
    if (action === "release" && child)
      payload.dependentInspectionRef = {
        recordType: "inspection-request",
        recordId: child.recordId,
        businessVersion: child.businessVersion,
      };
    try {
      const response = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/site-grade-disputes/${encodeURIComponent(disputeRef.recordId)}/commands/${action}`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, "Idempotency-Key": commandId.current },
          body: JSON.stringify(payload),
        },
      );
      if (!response.ok) {
        if (response.status === 502 || response.status >= 500) setLocked(true);
        else {
          commandId.current = "";
          setLocked(false);
        }
        setMessage(
          response.status === 403
            ? copy.accessDenied
            : response.status === 409
              ? copy.actionConflict
              : copy.actionFailed,
        );
        return;
      }
      clearDirty(guardKey);
      setMessage(copy.actionSaved);
      window.location.reload();
    } catch {
      setLocked(true);
      setMessage(copy.actionUnconfirmed);
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      className="grid gap-2 rounded-md border p-3"
      onSubmit={submit}
    >
      <h4 className="font-medium">{title}</h4>
      {hasUnsavedEdits ? <p className="text-sm text-muted-foreground" role="status">{copy.unsavedChanges}</p> : null}
      {child ? (
        <p>
          {copy.dependentInspection}:{" "}
          <bdi dir="ltr">
            {child.recordId} · v{child.businessVersion}
          </bdi>
        </p>
      ) : null}
      <div className="grid gap-1">
        <Label htmlFor={`dispute-reason-${action}-${child?.recordId ?? ""}`}>{copy.reason}</Label>
        <Textarea
          disabled={pending || locked}
          id={`dispute-reason-${action}-${child?.recordId ?? ""}`}
          maxLength={10000}
          required
          value={reason}
          onChange={(event) => { markDirty(guardKey); setReason(event.target.value); }}
        />
      </div>
      {action === "review" || action === "decide" ? (
        <div className="grid gap-2">
          <Label htmlFor={`dispute-outcome-${action}`}>{copy.outcome}</Label>
          <select
            className="h-10 rounded-md border bg-background px-3"
            disabled={pending || locked}
            id={`dispute-outcome-${action}`}
            required
            value={outcome}
            onChange={(event) => { markDirty(guardKey); setOutcome(event.target.value as "upheld" | "overturned"); }}
          >
            <option disabled value="">{copy.selectOutcome}</option>
            <option value="upheld">{copy.upheld}</option>
            <option value="overturned">{copy.overturned}</option>
          </select>
        </div>
      ) : null}
      {evidenceRequired ? (
        <fieldset className="grid gap-1">
          <legend className="font-medium">{copy.requiredEvidence}</legend>
          {evidenceIds.map((id) => (
            <Label className="flex items-center gap-2" key={id}>
              <Input
                checked={selectedEvidence.includes(id)}
                disabled={pending || locked}
                type="checkbox"
                onChange={(event) => {
                  markDirty(guardKey);
                  setSelectedEvidence((current) =>
                    event.target.checked ? [...new Set([...current, id])] : current.filter((item) => item !== id),
                  );
                }}
              />
              <bdi dir="ltr">{id}</bdi>
            </Label>
          ))}
        </fieldset>
      ) : null}
      <Button disabled={pending} type="submit">
        {pending ? copy.savingAction : locked ? copy.retryAction : copy.saveAction}
      </Button>
      {message ? (
        <p className="text-muted-foreground text-sm" role="status">
          {message}
        </p>
      ) : null}
    </form>
  );
}
