"use client";

import { ShortRef } from "@/components/short-ref";
import { onboardingMessages } from "@/lib/i18n/onboarding-copy";
import { useRef, useState } from "react";

import { useParams, useRouter } from "next/navigation";

import { type Blocker, BlockerHelp } from "@/components/blocker-help";
import { executionBlockerCopy } from "@/lib/i18n/execution-blocker-copy";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SiteEvidencePreview } from "../../../../../site/site-evidence-preview";
import { buildHandoverRevisionPayload } from "@/lib/contract-handover-revision.mjs";
import { interpolate } from "@/lib/i18n/dashboard-locale";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import type { DashboardLocaleCopy, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import type { ContractSiteHandoverResult } from "@/server/auth/dashboard-data.mjs";

import { FileDropInput } from "@/components/file-drop-input";
type Ready = Extract<ContractSiteHandoverResult, { status: "ready" }>;
type EligibleSigners = {
  ownerProjectManagers: Array<{ accountId: string; label: string }>;
  contractorSiteManagers: Array<{ accountId: string; label: string }>;
};
type Props = {
  result: Ready;
  signerRole: string | null;
  contractId: string;
  contractBusinessVersion: number;
  eligibleSigners: EligibleSigners | null;
  locale: "en" | "ar";
  timeZone: string;
  copy: DashboardLocaleCopy<(typeof dashboardMessages)["en"]["workspace"]["handover"]["panel"]>;
};

function localDateTime(value: string, locale: "en" | "ar", timeZone: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  try {
    return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-US", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone,
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-US", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    }).format(date);
  }
}

function localDate(value: string, locale: "en" | "ar") {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-US", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}

function formatNumber(value: number | undefined, locale: "en" | "ar") {
  return value === undefined ? "—" : new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US").format(value);
}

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

export function SiteHandoverPanel({ result, signerRole, contractId, contractBusinessVersion, eligibleSigners, locale, timeZone, copy }: Props) {
  const router = useRouter();
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const handover = result.handover;
  const roleLabels: Record<string, string> = {
    "owner-project-manager": copy.ownerProjectManager,
    "contractor-site-manager": copy.contractorSiteManager,
    "execution-resident-engineer": copy.residentEngineer,
  };
  const attachmentCommandId = useRef("");
  const attachmentFileInputRef = useRef<HTMLInputElement>(null);
  const revisionCommandId = useRef("");
  const createCommandId = useRef("");
  const [attachmentPending, setAttachmentPending] = useState(false);
  const [revisionPending, setRevisionPending] = useState(false);
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [message, setMessage] = useState("");
  const [revisionMessage, setRevisionMessage] = useState("");
  const [createPending, setCreatePending] = useState(false);
  const [createMessage, setCreateMessage] = useState("");
  const [createFields, setCreateFields] = useState({
    inspectionDate: "",
    effectiveDate: "",
    siteConditions: "",
    constraints: "",
    observations: "",
    designatedOwnerProjectManagerId: "",
    designatedContractorSiteManagerId: "",
  });
  const [revisionFields, setRevisionFields] = useState(() => ({
    inspectionDate: handover?.inspectionDate ?? "",
    effectiveDate: handover?.effectiveDate ?? "",
    siteConditions: handover?.siteConditions ?? "",
    constraints: handover?.constraints ?? "",
    observations: handover?.observations ?? "",
  }));

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!eligibleSigners) return;
    const csrf = csrfToken();
    if (!csrf) {
      setCreateMessage(copy.refreshSession);
      return;
    }
    if (
      !createFields.inspectionDate ||
      !createFields.effectiveDate ||
      createFields.inspectionDate > createFields.effectiveDate ||
      !createFields.siteConditions.trim() ||
      !createFields.constraints.trim() ||
      !createFields.observations.trim() ||
      !eligibleSigners.ownerProjectManagers.some(
        (signer) => signer.accountId === createFields.designatedOwnerProjectManagerId,
      ) ||
      !eligibleSigners.contractorSiteManagers.some(
        (signer) => signer.accountId === createFields.designatedContractorSiteManagerId,
      )
    ) {
      setCreateMessage(copy.createIncomplete);
      return;
    }
    createCommandId.current ||= crypto.randomUUID();
    setCreatePending(true);
    setCreateMessage("");
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/site-handovers`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({
          commandId: createCommandId.current,
          expectedContractRecordVersion: result.contract.recordVersion,
          contractBusinessVersion,
          ...createFields,
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || body?.status !== "created") {
        const errors: Record<string, string> = {
          denied: copy.createDenied,
          conflict: copy.createConflict,
          invalid: copy.createInvalid,
          inaccessible: copy.inaccessible,
          unavailable: copy.createUnconfirmed,
        };
        setCreateMessage(errors[body?.status] ?? copy.createFailed);
        return;
      }
      createCommandId.current = "";
      clearDirty("handover:create");
      setCreateMessage(copy.createSuccess);
      router.refresh();
    } catch {
      setCreateMessage(copy.createUnconfirmed);
    } finally {
      setCreatePending(false);
    }
  }

  async function uploadAttachment() {
    if (!handover || !attachmentFile || signerRole !== "execution-resident-engineer") return;
    const csrf = csrfToken();
    if (!csrf) {
      setMessage(copy.refreshSession);
      return;
    }
    attachmentCommandId.current ||= crypto.randomUUID();
    const form = new FormData();
    form.append("file", attachmentFile);
    setAttachmentPending(true);
    setMessage("");
    try {
      const response = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/site-handovers/${encodeURIComponent(handover.id)}/attachments`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "X-CSRF-Token": csrf, "Idempotency-Key": attachmentCommandId.current },
          body: form,
        },
      );
      const body = await response.json().catch(() => null);
      if (!response.ok || body?.status !== "uploaded") {
        const errors: Record<string, string> = {
          denied: copy.attachmentDenied,
          conflict: copy.attachmentConflict,
          inaccessible: copy.inaccessible,
          invalid: copy.attachmentInvalid,
          unavailable: copy.attachmentUnconfirmed,
        };
        setMessage(errors[body?.status] ?? copy.attachmentFailed);
        return;
      }
      attachmentCommandId.current = "";
      setAttachmentFile(null);
      if (attachmentFileInputRef.current) attachmentFileInputRef.current.value = "";
      clearDirty("handover:attachment");
      setMessage(copy.attachmentSuccess);
      router.refresh();
    } catch {
      setMessage(copy.attachmentUnconfirmed);
    } finally {
      setAttachmentPending(false);
    }
  }

  const signCommandId = useRef("");
  const [signPending, setSignPending] = useState(false);
  const [signMessage, setSignMessage] = useState("");
  // Owner rule 17 Dec 2026: a refused signature says why and, when it waits on someone else, tells them.
  const [signRefusal, setSignRefusal] = useState<Blocker | null>(null);
  const signCopy = onboardingMessages[locale].handoverSign;
  const blockerCopy = executionBlockerCopy[locale];
  const routeParams = useParams<{ projectId?: string }>();
  const projectId = typeof routeParams.projectId === "string" ? routeParams.projectId : "";

  async function signHandover() {
    if (!handover || !signerRole || signPending) return;
    const csrf = csrfToken();
    if (!csrf) {
      setSignMessage(copy.refreshSession);
      return;
    }
    signCommandId.current ||= crypto.randomUUID();
    setSignPending(true);
    setSignMessage("");
    setSignRefusal(null);
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/site-handovers/${encodeURIComponent(handover.id)}/sign`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ commandId: signCommandId.current, expectedHandoverVersion: handover.businessVersion }),
      });
      const body = await response.json().catch(() => null);
      if (response.ok && body?.status === "signed") {
        setSignMessage(signCopy.success);
        router.refresh();
      } else if (response.status === 403 && body?.status === "denied")
        setSignRefusal({ kind: "contract.handover-not-signed", subjectId: contractId, reason: blockerCopy.handoverNotSigner });
      else if (response.status === 422 && body?.status === "attachment-required")
        setSignRefusal({ kind: "contract.handover-not-signed", subjectId: contractId, reason: blockerCopy.handoverEvidenceMissing });
      else if (response.status === 403) setSignMessage(signCopy.denied);
      else if (response.status === 409) setSignMessage(signCopy.conflict);
      else setSignMessage(signCopy.failed);
    } catch {
      setSignMessage(signCopy.failed);
    } finally {
      setSignPending(false);
    }
  }

  async function revise(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!handover || signerRole !== "execution-resident-engineer") return;
    const csrf = csrfToken();
    if (!csrf) {
      setRevisionMessage(copy.refreshSession);
      return;
    }
    const prepared = buildHandoverRevisionPayload({
      contractRecordVersion: result.contract.recordVersion,
      contractBusinessVersion: handover.contractBusinessVersion,
      handoverVersion: handover.businessVersion,
      ...revisionFields,
    });
    if (prepared.status !== "ready") {
      setRevisionMessage(copy.revisionIncomplete);
      return;
    }
    revisionCommandId.current ||= crypto.randomUUID();
    setRevisionPending(true);
    setRevisionMessage("");
    try {
      const response = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/site-handovers/${encodeURIComponent(handover.id)}/revise`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
          body: JSON.stringify({ commandId: revisionCommandId.current, ...prepared.payload }),
        },
      );
      const body = await response.json().catch(() => null);
      if (!response.ok || body?.status !== "revised") {
        const errors: Record<string, string> = {
          denied: copy.revisionDenied,
          conflict: copy.revisionConflict,
          invalid: copy.revisionInvalid,
          inaccessible: copy.inaccessible,
          unavailable: copy.revisionUnconfirmed,
        };
        setRevisionMessage(errors[body?.status] ?? copy.revisionFailed);
        return;
      }
      revisionCommandId.current = "";
      clearDirty("handover:revision");
      setRevisionMessage(copy.revisionSuccess);
      router.refresh();
    } catch {
      setRevisionMessage(copy.revisionUnconfirmed);
    } finally {
      setRevisionPending(false);
    }
  }

  let signoffContent: React.ReactNode;
  if (result.contract.state !== "Active") {
    signoffContent = (
      <p className="text-muted-foreground border-t pt-4 text-sm">
        {copy.signBlocked}
      </p>
    );
  } else if (!signerRole) {
    signoffContent = (
      <p className="text-muted-foreground border-t pt-4 text-sm">
        {copy.notDesignatedSigner}
      </p>
    );
  } else if (handover?.signatures.some((signature) => signature.roleId === signerRole)) {
    signoffContent = <p className="text-muted-foreground border-t pt-4 text-sm">{copy.alreadySigned}</p>;
  } else if (!handover?.attachmentReady) {
    signoffContent = <p className="text-muted-foreground border-t pt-4 text-sm" role="status">{copy.signAttachmentRequired}</p>;
  } else {
    signoffContent = (
      <div className="grid gap-3 border-t pt-4 text-sm">
        <p className="text-muted-foreground">{signCopy.description}</p>
        {signMessage ? (
          <p role="status" aria-live="polite">
            {signMessage}
          </p>
        ) : null}
        {signRefusal && projectId ? (
          <BlockerHelp projectId={projectId} blockers={[signRefusal]} notify title={blockerCopy.handoverTitle} />
        ) : null}
        {signRefusal && !projectId ? <p role="alert">{signRefusal.reason}</p> : null}
        <div>
          <Button type="button" disabled={signPending} onClick={signHandover}>
            {signPending ? signCopy.pending : signCopy.button}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <>
      {hasUnsavedChanges ? <p className="text-muted-foreground text-sm" role="status">{copy.unsavedStatus}</p> : null}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <CardTitle>{copy.contractStatus}</CardTitle>
              <CardDescription>
                {copy.contractStatusDescription}
              </CardDescription>
            </div>
            <Badge variant={result.contract.siteActivation === "Available" ? "default" : "secondary"}>
              {interpolate(copy.siteStatus, {
                status: result.contract.siteActivation === "Available" ? copy.siteAvailable : copy.siteLocked,
              })}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <Status label={copy.contractLabel} value={result.contract.state === "Active" ? copy.contractActive : copy.contractDraft} />
          <Status label={copy.programmeBaselineLabel} value={result.contract.programmeStatus === "BaselineLocked" ? copy.baselineLocked : copy.baselinePending} />
          <Status label={copy.contractVersionLabel} value={interpolate(copy.versionValue, { version: formatNumber(handover?.contractBusinessVersion, locale) })} />
        </CardContent>
      </Card>

      {handover ? (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <CardTitle>{interpolate(copy.handoverVersion, { version: formatNumber(handover.businessVersion, locale) })}</CardTitle>
                <CardDescription>{copy.handoverVersionDescription}</CardDescription>
              </div>
              <Badge variant="secondary">{interpolate(copy.signatureCount, { count: formatNumber(handover.signatures.length, locale) })}</Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Status label={copy.inspectionDate} value={localDate(handover.inspectionDate, locale)} />
              <Status label={copy.effectiveDate} value={localDate(handover.effectiveDate, locale)} />
              <Status label={copy.siteConditions} value={handover.siteConditions} />
              <Status label={copy.constraints} value={handover.constraints} />
              <Status label={copy.observations} value={handover.observations} />
            </div>
            <div className="space-y-2 border-t pt-4">
              <h2 className="text-sm font-medium">{copy.supportingEvidence}</h2>
              {!handover.attachmentReady ? <p className="text-muted-foreground text-sm" role="status">{copy.attachmentRequired}</p> : null}
              {handover.attachments.length ? (
                <ul className="space-y-2">
                  {handover.attachments.map((attachment) => (
                    <li key={attachment.fileVersionId} className="rounded-md border p-3 text-sm">
                      <p className="font-medium break-words" dir="auto">{attachment.filename}</p>
                      <p className="text-muted-foreground text-xs">
                        <bdi dir="ltr">{attachment.mediaType}</bdi>
                        <span aria-hidden="true"> · </span>
                        <bdi dir="auto">{localDateTime(attachment.recordedAt, locale, timeZone)}</bdi>
                        <span aria-hidden="true"> · </span>
                        <ShortRef id={attachment.fileVersionId} />
                      </p>
                      <div className="mt-3">
                        <SiteEvidencePreview
                          href={`/api/contracts/${encodeURIComponent(contractId)}/site-handovers/${encodeURIComponent(handover.id)}/versions/${handover.businessVersion}/attachments/${encodeURIComponent(attachment.fileVersionId)}/content`}
                          label={attachment.filename}
                          previewLabel={copy.attachmentPreview.previewFile}
                          closeLabel={copy.attachmentPreview.closePreview}
                          downloadLabel={copy.attachmentPreview.openOrDownloadFile}
                          loadingLabel={copy.attachmentPreview.previewLoading}
                          unsupportedLabel={copy.attachmentPreview.previewUnsupported}
                          failedLabel={copy.attachmentPreview.previewFailed}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground text-sm">
                  {copy.noEvidence}
                </p>
              )}
              {result.contract.state === "Active" &&
              signerRole === "execution-resident-engineer" &&
              handover.signatures.length === 0 ? (
                <div className="space-y-2 rounded-md border p-3">
                  <label className="text-sm font-medium" htmlFor="handover-attachment">
                    {copy.addPrivateEvidence}
                  </label>
                  <FileDropInput
                    id="handover-attachment"
                    ref={attachmentFileInputRef}
                    type="file"
                    onChange={(event) => {
                      const file = event.currentTarget.files?.[0] ?? null;
                      setAttachmentFile(file);
                      attachmentCommandId.current = "";
                      if (file) markDirty("handover:attachment");
                      else clearDirty("handover:attachment");
                    }}
                    disabled={attachmentPending}
                  />
                  <Button onClick={uploadAttachment} disabled={attachmentPending || !attachmentFile}>
                    {attachmentPending ? copy.uploading : copy.attachExactVersion}
                  </Button>
                  {message ? (
                    <p className="text-muted-foreground text-sm" role="status">
                      {message}
                    </p>
                  ) : null}
                  <p className="text-muted-foreground text-xs">{copy.attachmentPrivacy}</p>
                </div>
              ) : null}
              {handover.signatures.length > 0 ? (
                <p className="text-muted-foreground text-xs">
                  {copy.attachmentReadOnly}
                </p>
              ) : null}
            </div>
            <div className="space-y-2 border-t pt-4">
              <h2 className="text-sm font-medium">{copy.requiredParties}</h2>
              {Object.entries(roleLabels).map(([role, label]) => {
                const signature = handover.signatures.find((item) => item.roleId === role);
                return (
                  <div key={role} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3">
                    <span className="text-sm">{label}</span>
                    <Badge variant={signature ? "default" : "secondary"}>
                      {signature ? interpolate(copy.signedAt, { date: localDateTime(signature.recordedAt, locale, timeZone) }) : copy.pending}
                    </Badge>
                  </div>
                );
              })}
            </div>
            {result.contract.state === "Active" && signerRole === "execution-resident-engineer" ? (
              <form className="space-y-4 border-t pt-4" onSubmit={revise}>
                <div className="space-y-1">
                  <h2 className="text-sm font-medium">{copy.revisionTitle}</h2>
                  <p className="text-muted-foreground text-sm">
                    {copy.revisionDescription}
                  </p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label
                    className="flex flex-col gap-1 text-sm font-medium"
                    htmlFor="handover-revision-inspection-date"
                  >
                    {copy.inspectionDate}
                    <input
                      id="handover-revision-inspection-date"
                      className="rounded-md border bg-transparent px-3 py-2 text-sm"
                      type="date"
                      value={revisionFields.inspectionDate}
                      onChange={(event) => {
                        revisionCommandId.current = "";
                        markDirty("handover:revision");
                        setRevisionFields((fields) => ({ ...fields, inspectionDate: event.currentTarget.value }));
                      }}
                      disabled={revisionPending}
                      required
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-sm font-medium" htmlFor="handover-revision-effective-date">
                    {copy.effectiveDate}
                    <input
                      id="handover-revision-effective-date"
                      className="rounded-md border bg-transparent px-3 py-2 text-sm"
                      type="date"
                      value={revisionFields.effectiveDate}
                    onChange={(event) => {
                      revisionCommandId.current = "";
                      markDirty("handover:revision");
                      setRevisionFields((fields) => ({ ...fields, effectiveDate: event.currentTarget.value }));
                    }}
                      disabled={revisionPending}
                      required
                    />
                  </label>
                </div>
                <label className="flex flex-col gap-1 text-sm font-medium" htmlFor="handover-revision-site-conditions">
                  {copy.siteConditions}
                  <textarea
                    id="handover-revision-site-conditions"
                    className="min-h-24 rounded-md border bg-transparent px-3 py-2 text-sm"
                    value={revisionFields.siteConditions}
                    onChange={(event) => {
                      revisionCommandId.current = "";
                      markDirty("handover:revision");
                      setRevisionFields((fields) => ({ ...fields, siteConditions: event.currentTarget.value }));
                    }}
                    disabled={revisionPending}
                    maxLength={10000}
                    required
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm font-medium" htmlFor="handover-revision-constraints">
                  {copy.constraints}
                  <textarea
                    id="handover-revision-constraints"
                    className="min-h-24 rounded-md border bg-transparent px-3 py-2 text-sm"
                    value={revisionFields.constraints}
                    onChange={(event) => {
                      revisionCommandId.current = "";
                      markDirty("handover:revision");
                      setRevisionFields((fields) => ({ ...fields, constraints: event.currentTarget.value }));
                    }}
                    disabled={revisionPending}
                    maxLength={10000}
                    required
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm font-medium" htmlFor="handover-revision-observations">
                  {copy.observations}
                  <textarea
                    id="handover-revision-observations"
                    className="min-h-24 rounded-md border bg-transparent px-3 py-2 text-sm"
                    value={revisionFields.observations}
                    onChange={(event) => {
                      revisionCommandId.current = "";
                      markDirty("handover:revision");
                      setRevisionFields((fields) => ({ ...fields, observations: event.currentTarget.value }));
                    }}
                    disabled={revisionPending}
                    maxLength={10000}
                    required
                  />
                </label>
                <div className="space-y-2">
                  <Button type="submit" disabled={revisionPending}>
                    {revisionPending ? copy.recordingRevision : copy.createRevision}
                  </Button>
                  {revisionMessage ? (
                    <p className="text-muted-foreground text-sm" role="status">
                      {revisionMessage}
                    </p>
                  ) : null}
                </div>
              </form>
            ) : null}
            {signoffContent}
            {result.contract.programmeStatus === "PendingApproval" && result.contract.siteActivation === "Available" ? (
              <p className="text-muted-foreground border-t pt-4 text-sm">
                {copy.siteAvailableWithPendingBaseline}
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{copy.noHandoverTitle}</CardTitle>
            <CardDescription>
              {copy.noHandoverDescription}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {(() => {
              if (result.contract.state !== "Active")
                return (
                  <p className="text-muted-foreground text-sm">
                    {copy.createInactive}
                  </p>
                );
              if (!eligibleSigners)
                return (
                  <p className="text-muted-foreground text-sm">
                    {copy.createUnavailable}
                  </p>
                );
              if (
                eligibleSigners.ownerProjectManagers.length === 0 ||
                eligibleSigners.contractorSiteManagers.length === 0
              )
                return (
                  <p className="text-muted-foreground text-sm">
                    {copy.missingEligibleSigners}
                  </p>
                );
              return (
                <form className="space-y-4" onSubmit={create}>
                  <p className="text-muted-foreground text-sm">
                    {copy.createDescription}
                  </p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <HandoverDateInput
                      id="handover-create-inspection-date"
                      label={copy.inspectionDate}
                      value={createFields.inspectionDate}
                      disabled={createPending}
                      onChange={(value) => {
                        createCommandId.current = "";
                        markDirty("handover:create");
                        setCreateFields((fields) => ({ ...fields, inspectionDate: value }));
                      }}
                    />
                    <HandoverDateInput
                      id="handover-create-effective-date"
                      label={copy.effectiveDate}
                      value={createFields.effectiveDate}
                      disabled={createPending}
                      onChange={(value) => {
                        createCommandId.current = "";
                        markDirty("handover:create");
                        setCreateFields((fields) => ({ ...fields, effectiveDate: value }));
                      }}
                    />
                  </div>
                  <HandoverSignerSelect
                    id="handover-create-owner-pm"
                    label={copy.ownerProjectManager}
                    value={createFields.designatedOwnerProjectManagerId}
                    disabled={createPending}
                    signers={eligibleSigners.ownerProjectManagers}
                    placeholder={copy.selectCurrentSigner}
                    onChange={(value) => {
                      createCommandId.current = "";
                      markDirty("handover:create");
                      setCreateFields((fields) => ({ ...fields, designatedOwnerProjectManagerId: value }));
                    }}
                  />
                  <HandoverSignerSelect
                    id="handover-create-contractor-sm"
                    label={copy.contractorSiteManager}
                    value={createFields.designatedContractorSiteManagerId}
                    disabled={createPending}
                    signers={eligibleSigners.contractorSiteManagers}
                    placeholder={copy.selectCurrentSigner}
                    onChange={(value) => {
                      createCommandId.current = "";
                      markDirty("handover:create");
                      setCreateFields((fields) => ({ ...fields, designatedContractorSiteManagerId: value }));
                    }}
                  />
                  {(
                    [
                      ["siteConditions", copy.siteConditions],
                      ["constraints", copy.constraints],
                      ["observations", copy.observations],
                    ] as const
                  ).map(([field, label]) => (
                    <HandoverTextField
                      key={field}
                      id={`handover-create-${field}`}
                      label={label}
                      value={createFields[field]}
                      disabled={createPending}
                      onChange={(value) => {
                        createCommandId.current = "";
                        markDirty("handover:create");
                        setCreateFields((fields) => ({ ...fields, [field]: value }));
                      }}
                    />
                  ))}
                  <div className="space-y-2">
                    <Button type="submit" disabled={createPending}>
                      {createPending ? copy.recordingHandover : copy.recordHandover}
                    </Button>
                    {createMessage ? (
                      <p className="text-muted-foreground text-sm" role="status">
                        {createMessage}
                      </p>
                    ) : null}
                  </div>
                </form>
              );
            })()}
          </CardContent>
        </Card>
      )}
    </>
  );
}

function Status({ label, value }: { label: string; value: string }) {
  return (
    <div className="space-y-1">
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className="text-sm font-medium break-words"><bdi dir="auto">{value}</bdi></p>
    </div>
  );
}

function HandoverDateInput({
  id,
  label,
  value,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm font-medium" htmlFor={id}>
      {label}
      <input
        id={id}
        className="rounded-md border bg-transparent px-3 py-2 text-sm"
        type="date"
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
        disabled={disabled}
        required
      />
    </label>
  );
}

function HandoverSignerSelect({
  id,
  label,
  value,
  disabled,
  signers,
  placeholder,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  disabled: boolean;
  signers: Array<{ accountId: string; label: string }>;
  placeholder: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm font-medium" htmlFor={id}>
      {label}
      <select
        id={id}
        className="rounded-md border bg-transparent px-3 py-2 text-sm"
        dir="auto"
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
        disabled={disabled}
        required
      >
        <option value="">{placeholder}</option>
        {signers.map((signer) => (
          <option key={signer.accountId} value={signer.accountId}>
            {signer.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function HandoverTextField({
  id,
  label,
  value,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm font-medium" htmlFor={id}>
      {label}
      <textarea
        id={id}
        className="min-h-24 rounded-md border bg-transparent px-3 py-2 text-sm"
        dir="auto"
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
        disabled={disabled}
        maxLength={10000}
        required
      />
    </label>
  );
}
