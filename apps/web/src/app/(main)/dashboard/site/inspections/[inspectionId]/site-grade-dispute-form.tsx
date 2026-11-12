"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import type { DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";

import { SiteEvidencePreview } from "../../site-evidence-preview";

type Props = {
  contractId: string;
  copy: (typeof dashboardMessages)[DashboardLocale]["siteInspection"];
  decision: { ref: { recordId: string; businessVersion: number }; grade: "C" | "D"; reason: string };
  evidenceFileVersionIds: string[];
  inspectionId: string;
  locale: DashboardLocale;
  target: { recordId: string; businessVersion: number };
};

function csrfToken(): string | null {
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

export function SiteGradeDisputeForm({
  contractId,
  copy,
  decision,
  evidenceFileVersionIds,
  inspectionId,
  locale,
  target,
}: Props) {
  const commandId = useRef("");
  const draftKey = `site-grade-dispute:${inspectionId}`;
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.dispute.leaveUnsavedConfirm);
  const [reason, setReason] = useState("");
  const [selectedEvidenceFileVersionIds, setSelectedEvidenceFileVersionIds] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [locked, setLocked] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [message, setMessage] = useState("");
  if (decision.grade !== "C" && decision.grade !== "D") return null;

  function selectEvidence(fileVersionId: string, selected: boolean) {
    if (locked) return;
    commandId.current = "";
    setSelectedEvidenceFileVersionIds((current) =>
      selected ? [...new Set([...current, fileVersionId])] : current.filter((id) => id !== fileVersionId),
    );
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const csrf = csrfToken();
    if (!csrf) {
      setMessage(copy.dispute.missingCsrf);
      return;
    }
    if (!reason.trim() || selectedEvidenceFileVersionIds.length === 0) {
      setMessage(copy.dispute.invalidSubmission);
      return;
    }
    commandId.current ||= crypto.randomUUID();
    setLocked(true);
    setPending(true);
    setMessage("");
    try {
      const response = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/site-inspections/${encodeURIComponent(inspectionId)}/dispute`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
            "X-CSRF-Token": csrf,
            "Idempotency-Key": commandId.current,
          },
          body: JSON.stringify({
            target: {
              recordType: "inspection-request",
              recordId: target.recordId,
              businessVersion: target.businessVersion,
            },
            contractId,
            originalDecisionRef: {
              recordType: "inspection-grade",
              recordId: decision.ref.recordId,
              businessVersion: decision.ref.businessVersion,
            },
            reason: reason.trim(),
            evidenceFileVersionIds: selectedEvidenceFileVersionIds,
          }),
        },
      );
      const body: unknown = await response.json().catch(() => null);
      const status = body && typeof body === "object" && "status" in body ? body.status : "";
      if (!response.ok || status !== "submitted") {
        if ([400, 403, 404, 409, 422].includes(response.status)) {
          commandId.current = "";
          setLocked(false);
        }
        if (response.status === 403) setMessage(copy.dispute.accessDenied);
        else if (response.status === 409) setMessage(copy.dispute.conflict);
        else setMessage(copy.dispute.submissionFailed);
        return;
      }
      setSubmitted(true);
      setMessage(copy.dispute.submitted);
      clearDirty(draftKey);
    } catch {
      setMessage(copy.dispute.submissionUnconfirmed);
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      className="mt-4 grid gap-3"
      dir={locale === "ar" ? "rtl" : "ltr"}
      lang={locale}
      onChange={() => markDirty(draftKey)}
      onSubmit={submit}
    >
      {hasUnsavedChanges ? <p className="text-muted-foreground text-sm" role="status">{copy.dispute.unsavedChanges}</p> : null}
      <div className="grid gap-2">
        <Label htmlFor="site-grade-dispute-reason">{copy.dispute.reason}</Label>
        <Textarea
          disabled={pending || locked}
          id="site-grade-dispute-reason"
          maxLength={10000}
          value={reason}
          onChange={(event) => {
            if (locked) return;
            commandId.current = "";
            setReason(event.target.value);
          }}
        />
      </div>
      <fieldset className="grid gap-2">
        <legend className="font-medium">{copy.dispute.selectEvidence}</legend>
        <p className="text-muted-foreground text-sm">{copy.dispute.evidenceHint}</p>
        {evidenceFileVersionIds.map((fileVersionId, index) => {
          const id = `site-grade-dispute-evidence-${fileVersionId}`;
          return (
            <div className="grid gap-2" key={fileVersionId}>
              <Label className="flex items-center gap-2" htmlFor={id}>
                <Input
                  checked={selectedEvidenceFileVersionIds.includes(fileVersionId)}
                  disabled={pending || locked}
                  id={id}
                  type="checkbox"
                  onChange={(event) => selectEvidence(fileVersionId, event.target.checked)}
                />
                <bdi dir="ltr">{fileVersionId}</bdi>
              </Label>
              <SiteEvidencePreview
                closeLabel={copy.closePreview}
                downloadLabel={copy.openOrDownloadFile}
                failedLabel={copy.previewFailed}
                href={`/api/contracts/${encodeURIComponent(contractId)}/site-inspections/${encodeURIComponent(inspectionId)}/evidence/${encodeURIComponent(fileVersionId)}`}
                label={`${copy.evidence} ${index + 1}`}
                loadingLabel={copy.previewLoading}
                previewLabel={copy.previewFile}
                unsupportedLabel={copy.previewUnsupported}
              />
            </div>
          );
        })}
      </fieldset>
      <Button disabled={pending || submitted} type="submit">
        {pending ? copy.dispute.submitting : copy.dispute.submit}
      </Button>
      {message ? (
        <p className="text-muted-foreground text-sm" role="status">
          {message}
        </p>
      ) : null}
    </form>
  );
}
