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
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Check } from "lucide-react";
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
  // Owner request 19 Dec 2026: recording and revising open in a window, not inline under the record.
  const [createOpen, setCreateOpen] = useState(false);
  const [reviseOpen, setReviseOpen] = useState(false);
  const [uploadKey, setUploadKey] = useState(0);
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
      setCreateOpen(false);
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
      setUploadKey((key) => key + 1);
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
      setReviseOpen(false);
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
      <p className="text-muted-foreground text-sm">
        {copy.signBlocked}
      </p>
    );
  } else if (!signerRole) {
    signoffContent = (
      <p className="text-muted-foreground text-sm">
        {copy.notDesignatedSigner}
      </p>
    );
  } else if (handover?.signatures.some((signature) => signature.roleId === signerRole)) {
    signoffContent = <p className="text-muted-foreground text-sm">{copy.alreadySigned}</p>;
  } else if (!handover?.attachmentReady) {
    signoffContent = <p className="text-muted-foreground text-sm" role="status">{copy.signAttachmentRequired}</p>;
  } else {
    signoffContent = (
      <div className="grid gap-3 text-sm">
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

  function openRevise() {
    if (!handover) return;
    // Start from the version on screen, so nothing has to be typed again.
    setRevisionFields({
      inspectionDate: handover.inspectionDate,
      effectiveDate: handover.effectiveDate,
      siteConditions: handover.siteConditions,
      constraints: handover.constraints,
      observations: handover.observations,
    });
    revisionCommandId.current = "";
    setRevisionMessage("");
    setReviseOpen(true);
  }

  const isResidentEngineer = signerRole === "execution-resident-engineer";
  const designatedFor: Record<string, string | undefined> = {
    "owner-project-manager": handover?.designatedOwnerProjectManagerId,
    "contractor-site-manager": handover?.designatedContractorSiteManagerId,
    "execution-resident-engineer": handover?.designatedResidentEngineerId,
  };
  const contractActive = result.contract.state === "Active";
  const signedCount = handover?.signatures.length ?? 0;
  const steps = [
    { title: copy.stepRecord, hint: copy.stepRecordHint, done: Boolean(handover) },
    { title: copy.stepEvidence, hint: copy.stepEvidenceHint, done: Boolean(handover?.attachmentReady) },
    { title: copy.stepSign, hint: copy.stepSignHint, done: signedCount >= 3, count: `${formatNumber(signedCount, locale)} / ${formatNumber(3, locale)}` },
  ];
  const currentStep = steps.findIndex((step) => !step.done);
  const updateRevision = (field: keyof typeof revisionFields, value: string) => {
    revisionCommandId.current = "";
    markDirty("handover:revision");
    setRevisionFields((fields) => ({ ...fields, [field]: value }));
  };
  const updateCreate = (field: keyof typeof createFields, value: string) => {
    createCommandId.current = "";
    markDirty("handover:create");
    setCreateFields((fields) => ({ ...fields, [field]: value }));
  };

  return (
    <>
      {hasUnsavedChanges ? <p className="text-muted-foreground text-sm" role="status">{copy.unsavedStatus}</p> : null}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle>{copy.stepsTitle}</CardTitle>
            <Badge variant={result.contract.siteActivation === "Available" ? "default" : "secondary"}>
              {interpolate(copy.siteStatus, {
                status: result.contract.siteActivation === "Available" ? copy.siteAvailable : copy.siteLocked,
              })}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="grid gap-4">
          <ol className="grid gap-3 sm:grid-cols-3">
            {steps.map((step, index) => (
              <li
                key={step.title}
                className={`flex gap-3 rounded-lg border p-3 ${index === currentStep ? "border-foreground" : ""}`}
              >
                <span
                  className={`flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-medium ${step.done ? "bg-foreground text-background" : ""}`}
                  aria-hidden="true"
                >
                  {step.done ? <Check className="size-4" /> : formatNumber(index + 1, locale)}
                </span>
                <span className="grid gap-0.5">
                  <span className="text-sm font-medium">
                    {step.title}
                    {step.count && !step.done ? <span className="text-muted-foreground font-normal"> · {step.count}</span> : null}
                  </span>
                  <span className="text-muted-foreground text-xs">{step.hint}</span>
                  <span className="text-xs font-medium">
                    {step.done ? copy.stepDone : index === currentStep ? copy.stepNow : copy.stepLater}
                  </span>
                </span>
              </li>
            ))}
          </ol>
          <div className="text-muted-foreground flex flex-wrap gap-x-6 gap-y-1 border-t pt-3 text-xs">
            <span>{copy.contractLabel}: <span className="text-foreground font-medium">{contractActive ? copy.contractActive : copy.contractDraft}</span></span>
            <span>{copy.programmeBaselineLabel}: <span className="text-foreground font-medium">{result.contract.programmeStatus === "BaselineLocked" ? copy.baselineLocked : copy.baselinePending}</span></span>
            {handover ? (
              <span>{copy.contractVersionLabel}: <span className="text-foreground font-medium">{interpolate(copy.versionValue, { version: formatNumber(handover.contractBusinessVersion, locale) })}</span></span>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {handover ? (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <CardTitle>{interpolate(copy.handoverVersion, { version: formatNumber(handover.businessVersion, locale) })}</CardTitle>
                <CardDescription>{copy.handoverVersionDescription}</CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant="secondary">{interpolate(copy.signatureCount, { count: formatNumber(signedCount, locale) })}</Badge>
                {contractActive && isResidentEngineer ? (
                  <Button type="button" variant="outline" size="sm" onClick={openRevise}>
                    {copy.reviseButton}
                  </Button>
                ) : null}
              </div>
            </div>
          </CardHeader>
          <CardContent className="grid gap-6">
            <section className="grid gap-3">
              <h2 className="text-sm font-semibold">{copy.detailsTitle}</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <Status label={copy.inspectionDate} value={localDate(handover.inspectionDate, locale)} />
                <Status label={copy.effectiveDate} value={localDate(handover.effectiveDate, locale)} />
              </div>
              <div className="grid gap-3">
                <TextBlock label={copy.siteConditions} value={handover.siteConditions} />
                <TextBlock label={copy.constraints} value={handover.constraints} />
                <TextBlock label={copy.observations} value={handover.observations} />
              </div>
            </section>

            <section className="grid gap-3 border-t pt-5">
              <h2 className="text-sm font-semibold">{copy.supportingEvidence}</h2>
              {!handover.attachmentReady ? <p className="text-muted-foreground text-sm" role="status">{copy.attachmentRequired}</p> : null}
              {handover.attachments.length ? (
                <ul className="grid gap-2">
                  {handover.attachments.map((attachment) => (
                    <li key={attachment.fileVersionId} className="rounded-md border p-3 text-sm">
                      <p className="font-medium break-words" dir="auto">{attachment.filename}</p>
                      <p className="text-muted-foreground text-xs">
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
                <p className="text-muted-foreground text-sm">{copy.noEvidence}</p>
              )}
              {contractActive && isResidentEngineer && signedCount === 0 ? (
                <div className="grid gap-2 rounded-md border border-dashed p-3">
                  <label className="text-sm font-medium" htmlFor="handover-attachment">
                    {copy.addPrivateEvidence}
                  </label>
                  <FileDropInput
                    key={uploadKey}
                    id="handover-attachment"
                    ref={attachmentFileInputRef}
                    type="file"
                    accept="application/pdf,image/*"
                    onChange={(event) => {
                      const file = event.currentTarget.files?.[0] ?? null;
                      setAttachmentFile(file);
                      attachmentCommandId.current = "";
                      if (file) markDirty("handover:attachment");
                      else clearDirty("handover:attachment");
                    }}
                    disabled={attachmentPending}
                  />
                  <div className="flex flex-wrap items-center gap-3">
                    <Button type="button" onClick={uploadAttachment} disabled={attachmentPending || !attachmentFile}>
                      {attachmentPending ? copy.uploading : copy.attachExactVersion}
                    </Button>
                    {message ? <p className="text-muted-foreground text-sm" role="status">{message}</p> : null}
                  </div>
                  <p className="text-muted-foreground text-xs">{copy.attachmentPrivacy}</p>
                </div>
              ) : null}
              {signedCount > 0 ? <p className="text-muted-foreground text-xs">{copy.attachmentReadOnly}</p> : null}
            </section>

            <section className="grid gap-3 border-t pt-5">
              <h2 className="text-sm font-semibold">{copy.signOffTitle}</h2>
              <div className="grid gap-2 sm:grid-cols-3">
                {Object.entries(roleLabels).map(([role, label]) => {
                  const signature = handover.signatures.find((item) => item.roleId === role);
                  const designatedId = signature?.actorCustomerAccountId ?? designatedFor[role];
                  const name = designatedId ? handover.signerNames?.[designatedId] : undefined;
                  return (
                    <div key={role} className="grid gap-2 rounded-md border p-3">
                      <span className="grid gap-0.5">
                        {name ? <bdi className="text-sm font-medium" dir="auto">{name}</bdi> : null}
                        <span className={name ? "text-muted-foreground text-xs" : "text-sm font-medium"}>{label}</span>
                      </span>
                      <Badge variant={signature ? "default" : "secondary"} className="w-fit">
                        {signature ? interpolate(copy.signedAt, { date: localDateTime(signature.recordedAt, locale, timeZone) }) : copy.pending}
                      </Badge>
                    </div>
                  );
                })}
              </div>
              {signoffContent}
              {result.contract.programmeStatus === "PendingApproval" && result.contract.siteActivation === "Available" ? (
                <p className="text-muted-foreground text-sm">{copy.siteAvailableWithPendingBaseline}</p>
              ) : null}
            </section>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{copy.noHandoverTitle}</CardTitle>
            <CardDescription>{copy.noHandoverDescription}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            {!contractActive ? (
              <p className="text-muted-foreground text-sm">{copy.createInactive}</p>
            ) : !eligibleSigners ? (
              <p className="text-muted-foreground text-sm">{copy.createUnavailable}</p>
            ) : eligibleSigners.ownerProjectManagers.length === 0 || eligibleSigners.contractorSiteManagers.length === 0 ? (
              <p className="text-muted-foreground text-sm">{copy.missingEligibleSigners}</p>
            ) : (
              <div>
                <Button type="button" onClick={() => setCreateOpen(true)}>{copy.openRecordForm}</Button>
              </div>
            )}
            {createMessage && !createOpen ? <p className="text-muted-foreground text-sm" role="status">{createMessage}</p> : null}
          </CardContent>
        </Card>
      )}

      {eligibleSigners ? (
        <Dialog open={createOpen} onOpenChange={(open) => !createPending && setCreateOpen(open)}>
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>{copy.openRecordForm}</DialogTitle>
              <DialogDescription>{copy.createDescription}</DialogDescription>
            </DialogHeader>
            <form id="handover-create-form" className="grid gap-4" onSubmit={create}>
              <div className="grid gap-4 sm:grid-cols-2">
                <HandoverDateInput id="handover-create-inspection-date" label={copy.inspectionDate} value={createFields.inspectionDate} disabled={createPending} onChange={(value) => updateCreate("inspectionDate", value)} />
                <HandoverDateInput id="handover-create-effective-date" label={copy.effectiveDate} value={createFields.effectiveDate} disabled={createPending} onChange={(value) => updateCreate("effectiveDate", value)} />
                <HandoverSignerSelect id="handover-create-owner-pm" label={copy.ownerProjectManager} value={createFields.designatedOwnerProjectManagerId} disabled={createPending} signers={eligibleSigners.ownerProjectManagers} placeholder={copy.selectCurrentSigner} onChange={(value) => updateCreate("designatedOwnerProjectManagerId", value)} />
                <HandoverSignerSelect id="handover-create-contractor-sm" label={copy.contractorSiteManager} value={createFields.designatedContractorSiteManagerId} disabled={createPending} signers={eligibleSigners.contractorSiteManagers} placeholder={copy.selectCurrentSigner} onChange={(value) => updateCreate("designatedContractorSiteManagerId", value)} />
              </div>
              <HandoverTextField id="handover-create-siteConditions" label={copy.siteConditions} value={createFields.siteConditions} disabled={createPending} onChange={(value) => updateCreate("siteConditions", value)} />
              <HandoverTextField id="handover-create-constraints" label={copy.constraints} value={createFields.constraints} disabled={createPending} onChange={(value) => updateCreate("constraints", value)} />
              <HandoverTextField id="handover-create-observations" label={copy.observations} value={createFields.observations} disabled={createPending} onChange={(value) => updateCreate("observations", value)} />
              {createMessage ? <p className="text-muted-foreground text-sm" role="status">{createMessage}</p> : null}
            </form>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={createPending} onClick={() => setCreateOpen(false)}>{copy.cancel}</Button>
              <Button type="submit" form="handover-create-form" disabled={createPending}>
                {createPending ? copy.recordingHandover : copy.recordHandover}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}

      {handover && isResidentEngineer ? (
        <Dialog open={reviseOpen} onOpenChange={(open) => !revisionPending && setReviseOpen(open)}>
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>{copy.revisionTitle}</DialogTitle>
              <DialogDescription>{copy.revisionDescription}</DialogDescription>
            </DialogHeader>
            <form id="handover-revision-form" className="grid gap-4" onSubmit={revise}>
              <div className="grid gap-4 sm:grid-cols-2">
                <HandoverDateInput id="handover-revision-inspection-date" label={copy.inspectionDate} value={revisionFields.inspectionDate} disabled={revisionPending} onChange={(value) => updateRevision("inspectionDate", value)} />
                <HandoverDateInput id="handover-revision-effective-date" label={copy.effectiveDate} value={revisionFields.effectiveDate} disabled={revisionPending} onChange={(value) => updateRevision("effectiveDate", value)} />
              </div>
              <HandoverTextField id="handover-revision-site-conditions" label={copy.siteConditions} value={revisionFields.siteConditions} disabled={revisionPending} onChange={(value) => updateRevision("siteConditions", value)} />
              <HandoverTextField id="handover-revision-constraints" label={copy.constraints} value={revisionFields.constraints} disabled={revisionPending} onChange={(value) => updateRevision("constraints", value)} />
              <HandoverTextField id="handover-revision-observations" label={copy.observations} value={revisionFields.observations} disabled={revisionPending} onChange={(value) => updateRevision("observations", value)} />
              {revisionMessage ? <p className="text-muted-foreground text-sm" role="status">{revisionMessage}</p> : null}
            </form>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={revisionPending} onClick={() => setReviseOpen(false)}>{copy.cancel}</Button>
              <Button type="submit" form="handover-revision-form" disabled={revisionPending}>
                {revisionPending ? copy.recordingRevision : copy.createRevision}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}

function TextBlock({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-1 rounded-md bg-muted/40 p-3">
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className="text-sm leading-relaxed whitespace-pre-wrap break-words" dir="auto">{value}</p>
    </div>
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
