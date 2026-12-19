"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import type { MySealedTenderBid } from "@/server/auth/dashboard-data.mjs";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import { BoqPricing, type BoqPricingMode } from "./boq-pricing";
import { TenderAlternatives } from "./tender-alternatives";

import { TenderPrivateFilePreview } from "./private-file-preview";

import { FileDropInput } from "@/components/file-drop-input";
function csrfToken(): string | null {
  if (typeof document === "undefined") return null;
  const cookie = document.cookie
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith("blueprint-csrf="));
  if (!cookie) return null;
  try {
    return decodeURIComponent(cookie.slice("blueprint-csrf=".length));
  } catch {
    return null;
  }
}

export function sealedBidSubmissionErrorMessage(
  status: string,
  outstandingAddenda: number[],
  copy: {
    acknowledgementRequired: string;
    acknowledgementRequiredGeneric: string;
    rejected: string;
  },
  locale: DashboardLocale,
): string {
  if (status !== "addenda-unacknowledged") return copy.rejected;
  const numbers = outstandingAddenda
    .map((number) => new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(number))
    .join(locale === "ar" ? "، " : ", ");
  return numbers ? interpolate(copy.acknowledgementRequired, { numbers }) : copy.acknowledgementRequiredGeneric;
}

export function TenderBidActions({
  tenderId,
  initialBid,
  locale,
  timeZone,
  outstandingAddenda,
  alternativesAllowed,
  previewCopy,
}: {
  tenderId: string;
  initialBid: MySealedTenderBid;
  locale: DashboardLocale;
  timeZone: string;
  outstandingAddenda: number[];
  alternativesAllowed: boolean;
  previewCopy: {
    closePreview: string;
    download: string;
    previewFailed: string;
    previewFile: string;
    previewLoading: string;
    previewTitle: string;
    previewUnsupported: string;
  };
}) {
  const copy = dashboardMessages[locale].sealedBid;
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const draftDirtyKey = `tender-bid-draft-${tenderId}`;
  const revisionDirtyKey = `tender-bid-revision-${tenderId}`;
  const [technicalId, setTechnicalId] = useState(initialBid.technicalFileVersionId);
  const [financialId, setFinancialId] = useState(initialBid.financialEnvelopeId);
  const [receipt, setReceipt] = useState(initialBid.receipt);
  const [revisionFileId, setRevisionFileId] = useState<string | null>(null);
  const [revisionFinancialId, setRevisionFinancialId] = useState<string | null>(null);
  const [revisionSubmitted, setRevisionSubmitted] = useState(false);
  const [revisionPending, setRevisionPending] = useState(false);
  const [teamMembers, setTeamMembers] = useState<
    Array<{ memberId: string; name: string; role: string; cvFileVersionId: string | null; cvVersion: 1 }>
  >(initialBid.teamMembers.map((member) => ({ ...member })));
  const [teamUpload, setTeamUpload] = useState<string | null>(null);
  const [pendingEnvelope, setPendingEnvelope] = useState<"technical" | "financial" | null>(null);
  const [pendingSubmit, setPendingSubmit] = useState(false);
  const [uncertainEnvelope, setUncertainEnvelope] = useState<"technical" | "financial" | null>(null);
  const [message, setMessage] = useState("");
  const [boqMode, setBoqMode] = useState<BoqPricingMode>("loading");
  const boqDirtyKey = `tender-bid-boq-${tenderId}`;
  const uploadCommands = useRef<{ technical: string | null; financial: string | null }>({
    technical: null,
    financial: null,
  });
  const teamCvCommands = useRef(new Map<string, string>());
  const teamCvRetryFiles = useRef(new Map<string, File>());
  const submitCommand = useRef<string | null>(null);
  const revisionUploadCommand = useRef<string | null>(null);
  const revisionFinancialUploadCommand = useRef<string | null>(null);
  const revisionCommand = useRef<string | null>(null);

  async function upload(envelope: "technical" | "financial", event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const file = new FormData(form).get("file");
    const csrf = csrfToken();
    if (!(file instanceof File) || file.size === 0) {
      setMessage(copy.chooseEnvelopeFile);
      return;
    }
    if (!csrf) {
      setMessage(copy.restoreSession);
      return;
    }
    uploadCommands.current[envelope] ??= crypto.randomUUID();
    const commandId = uploadCommands.current[envelope];
    const data = new FormData();
    data.set("envelope", envelope);
    data.set("file", file);
    setPendingEnvelope(envelope);
    setMessage("");
    try {
      const response = await fetch(`/api/tenders/${encodeURIComponent(tenderId)}/bids/draft/evidence`, {
        method: "POST",
        headers: { "X-CSRF-Token": csrf, "Idempotency-Key": commandId },
        body: data,
      });
      const result = await response.json();
      if (response.ok && result.status === "uploaded") {
        if (envelope === "technical") setTechnicalId(result.fileVersionId);
        else setFinancialId(result.financialEnvelopeId);
        uploadCommands.current[envelope] = null;
        setUncertainEnvelope(null);
        setMessage(
          envelope === "technical"
            ? interpolate(copy.technicalUploaded, { id: result.fileVersionId })
            : interpolate(copy.financialSealed, { id: result.financialEnvelopeId }),
        );
      } else if (response.status === 401) {
        setMessage(copy.sessionExpired);
      } else if (response.status === 409) {
        setMessage(copy.savedEnvelope);
      } else {
        setUncertainEnvelope(envelope);
        setMessage(copy.uploadUnconfirmed);
      }
    } catch {
      setUncertainEnvelope(envelope);
      setMessage(copy.uploadUnconfirmed);
    } finally {
      setPendingEnvelope(null);
    }
  }

  async function submit() {
    const csrf = csrfToken();
    if (!csrf) {
      setMessage(copy.restoreSession);
      return;
    }
    if (!technicalId || !financialId || technicalId === financialId) {
      setMessage(copy.separateFiles);
      return;
    }
    submitCommand.current ??= crypto.randomUUID();
    setPendingSubmit(true);
    setMessage("");
    try {
      const response = await fetch(`/api/tenders/${encodeURIComponent(tenderId)}/bids/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, "Idempotency-Key": submitCommand.current },
        body: JSON.stringify({
          expected_concurrency_version: initialBid.packageRecordVersion,
          business_version: initialBid.packageBusinessVersion,
          package_version: initialBid.packageBusinessVersion,
          technical_file_version_id: technicalId,
          financial_envelope_id: financialId,
          team_members: teamMembers
            .filter((member) => member.cvFileVersionId)
            .map((member) => ({
              member_id: member.memberId,
              name: member.name,
              role: member.role,
              cv_file_version_id: member.cvFileVersionId,
              cv_version: member.cvVersion,
            })),
        }),
      });
      const result = await response.json();
      if ((response.ok || response.status === 409) && result.status === "submitted") {
        setReceipt(result.receipt);
        clearDirty(draftDirtyKey);
        submitCommand.current = null;
        setMessage(copy.receivedConfirmation);
      } else if (response.status === 401) {
        setMessage(copy.sessionExpired);
      } else if (result.status === "conflict") {
        setMessage(copy.alreadyReceived);
      } else if (response.status === 422) {
        setMessage(sealedBidSubmissionErrorMessage(result.status, outstandingAddenda, copy, locale));
      } else {
        setMessage(copy.submitUnconfirmed);
      }
    } catch {
      setMessage(copy.submitNetwork);
    } finally {
      setPendingSubmit(false);
    }
  }

  async function uploadRevisionTechnical(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = new FormData(event.currentTarget).get("revision-technical-file");
    const revision = initialBid.revision;
    const csrf = csrfToken();
    if (!(file instanceof File) || file.size === 0 || !revision) return setMessage(copy.revisionChooseFile);
    if (!csrf) return setMessage(copy.restoreSession);
    setRevisionPending(true);
    setMessage("");
    try {
      const data = new FormData();
      data.set("envelope", "revision_technical");
      data.set("bid_id", revision.currentBidId);
      data.set("file", file);
      revisionUploadCommand.current ??= crypto.randomUUID();
      const response = await fetch(`/api/tenders/${encodeURIComponent(tenderId)}/bids/draft/evidence`, {
        method: "POST",
        headers: { "X-CSRF-Token": csrf, "Idempotency-Key": revisionUploadCommand.current },
        body: data,
      });
      const result = await response.json();
      if (response.ok && result.status === "uploaded" && result.bidId === revision.currentBidId) {
        revisionUploadCommand.current = null;
        markDirty(revisionDirtyKey);
        setRevisionFileId(result.fileVersionId);
        setMessage(copy.revisionTechnicalUploaded);
      } else if (response.status === 401) setMessage(copy.sessionExpired);
      else if (response.status === 409) {
        revisionUploadCommand.current = null;
        setMessage(copy.revisionConflict);
      } else {
        if (response.status === 422) revisionUploadCommand.current = null;
        setMessage(copy.revisionUploadFailed);
      }
    } catch {
      setMessage(copy.revisionUploadUnconfirmed);
    } finally {
      setRevisionPending(false);
    }
  }

  async function uploadRevisionFinancial(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = new FormData(event.currentTarget).get("revision-financial-file");
    const revision = initialBid.revision;
    const csrf = csrfToken();
    if (!(file instanceof File) || file.size === 0 || !revision) return setMessage(copy.revisionChooseFinancialFile);
    if (!csrf) return setMessage(copy.restoreSession);
    setRevisionPending(true);
    setMessage("");
    try {
      const data = new FormData();
      data.set("envelope", "revision_financial");
      data.set("bid_id", revision.currentBidId);
      data.set("file", file);
      revisionFinancialUploadCommand.current ??= crypto.randomUUID();
      const response = await fetch(`/api/tenders/${encodeURIComponent(tenderId)}/bids/draft/evidence`, {
        method: "POST",
        headers: { "X-CSRF-Token": csrf, "Idempotency-Key": revisionFinancialUploadCommand.current },
        body: data,
      });
      const result = await response.json();
      if (response.ok && result.status === "uploaded" && result.envelope === "revision_financial" && result.draftId === revision.currentBidId) {
        revisionFinancialUploadCommand.current = null;
        markDirty(revisionDirtyKey);
        setRevisionFinancialId(result.financialEnvelopeId);
        setMessage(copy.revisionFinancialUploaded);
      } else if (response.status === 401) setMessage(copy.sessionExpired);
      else if (response.status === 409) {
        revisionFinancialUploadCommand.current = null;
        setMessage(copy.revisionConflict);
      } else {
        if (response.status === 422) revisionFinancialUploadCommand.current = null;
        setMessage(copy.revisionUploadFailed);
      }
    } catch {
      setMessage(copy.revisionUploadUnconfirmed);
    } finally {
      setRevisionPending(false);
    }
  }

  async function submitRevision() {
    const revision = initialBid.revision;
    const csrf = csrfToken();
    if (!revision || !revisionFileId) return setMessage(copy.revisionChooseFile);
    if (!(revisionFinancialId || financialId)) return setMessage(copy.revisionChooseBothFiles);
    if (!csrf) return setMessage(copy.restoreSession);
    revisionCommand.current ??= crypto.randomUUID();
    setRevisionPending(true);
    setMessage("");
    try {
      const response = await fetch(`/api/tenders/${encodeURIComponent(tenderId)}/bids/revise`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, "Idempotency-Key": revisionCommand.current },
        body: JSON.stringify({
          expected_concurrency_version: revision.expectedConcurrencyVersion,
          business_version: initialBid.packageBusinessVersion,
          current_bid_id: revision.currentBidId,
          current_bid_version: revision.currentBidVersion,
          package_version: initialBid.packageBusinessVersion,
          technical_file_version_id: revisionFileId,
          financial_envelope_id: revisionFinancialId ?? financialId!,
        }),
      });
      const result = await response.json();
      if (response.ok && result.status === "revised") {
        revisionCommand.current = null;
        setReceipt(result.receipt);
        clearDirty(revisionDirtyKey);
        setTechnicalId(revisionFileId);
        setFinancialId(revisionFinancialId ?? financialId);
        setRevisionSubmitted(true);
        setMessage(interpolate(copy.revisionReceived, { version: result.receipt.businessVersion }));
      } else if (response.status === 401) setMessage(copy.sessionExpired);
      else if (result.status === "addenda-unacknowledged") {
        setMessage(sealedBidSubmissionErrorMessage(result.status, outstandingAddenda, copy, locale));
      }
      else if (response.status === 409) {
        revisionCommand.current = null;
        setMessage(copy.revisionConflict);
      } else if (result.status === "window-closed") setMessage(copy.revisionWindowClosed);
      else setMessage(copy.revisionSubmitFailed);
    } catch {
      setMessage(copy.revisionUnconfirmed);
    } finally {
      setRevisionPending(false);
    }
  }

  function addTeamMember() {
    markDirty(draftDirtyKey);
    setTeamMembers((members) => [
      ...members,
      { memberId: crypto.randomUUID(), name: "", role: "", cvFileVersionId: null, cvVersion: 1 },
    ]);
  }

  async function uploadTeamCv(memberId: string, event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const selectedFile = form.get("team-cv");
    const file = teamCvRetryFiles.current.get(memberId) ?? selectedFile;
    const member = teamMembers.find((item) => item.memberId === memberId);
    const csrf = csrfToken();
    if (!(file instanceof File) || file.size === 0 || !member?.name.trim() || !member.role.trim()) {
      setMessage(copy.enterTeam);
      return;
    }
    if (!csrf) {
      setMessage(copy.restoreSession);
      return;
    }
    setTeamUpload(memberId);
    teamCvRetryFiles.current.set(memberId, file);
    const data = new FormData();
    data.set("envelope", "team_cv");
    data.set("member_id", memberId);
    data.set("name", member.name);
    data.set("role", member.role);
    data.set("file", file);
    const commandId = teamCvCommands.current.get(memberId) ?? crypto.randomUUID();
    teamCvCommands.current.set(memberId, commandId);
    try {
      const response = await fetch(`/api/tenders/${encodeURIComponent(tenderId)}/bids/draft/evidence`, {
        method: "POST",
        headers: { "X-CSRF-Token": csrf, "Idempotency-Key": commandId },
        body: data,
      });
      const result = await response.json();
      if (response.ok && result.status === "uploaded" && result.memberId === memberId) {
        teamCvCommands.current.delete(memberId);
        teamCvRetryFiles.current.delete(memberId);
        setTeamMembers((members) =>
          members.map((item) =>
            item.memberId === memberId ? { ...item, cvFileVersionId: result.fileVersionId, cvVersion: 1 } : item,
          ),
        );
        setMessage(interpolate(copy.cvSavedFor, { name: member.name }));
      } else {
        if ([403, 404, 409, 422].includes(response.status)) {
          teamCvCommands.current.delete(memberId);
          teamCvRetryFiles.current.delete(memberId);
        }
        setMessage(response.status === 409 ? copy.cvExists : copy.cvUnconfirmed);
      }
    } catch {
      setMessage(copy.cvNetwork);
    } finally {
      setTeamUpload(null);
    }
  }

  const alternativesCopy = dashboardMessages[locale].tenderAlternatives;
  return (
    <div className="space-y-5">
    {alternativesAllowed ? (
      <section className="rounded-lg border border-sky-300 bg-sky-50 p-4 text-sm dark:border-sky-800 dark:bg-sky-950/40">
        <h2 className="font-semibold text-base">{alternativesCopy.noticeTitle}</h2>
        <p className="mt-1">{alternativesCopy.noticeIntro}</p>
        <ol className="mt-2 grid list-decimal gap-1.5 ps-5">
          {alternativesCopy.noticePoints.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ol>
      </section>
    ) : null}
    <Card>
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>{copy.intro}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {hasUnsavedChanges ? <p className="text-muted-foreground text-sm" role="status">{copy.unsavedChanges}</p> : null}
        {receipt ? (
          <div className="rounded-md border p-3 text-sm">
            <p className="font-medium">{copy.received}</p>
            <p className="text-muted-foreground">
              {interpolate(copy.receipt, { id: receipt.recordId, date: formatProjectDateTime(receipt.serverReceivedAt, locale, timeZone) })}
            </p>
            {technicalId ? (
              <div className="mt-3">
                <TenderPrivateFilePreview
                  copy={previewCopy}
                  fileLabel={copy.technical}
                  fileUrl={`/api/tenders/${encodeURIComponent(tenderId)}/bids/${encodeURIComponent(receipt.recordId)}/technical-document`}
                  locale={locale}
                />
              </div>
            ) : null}
            {teamMembers.filter((member) => member.cvFileVersionId).map((member) => (
              <div className="mt-3" key={member.memberId}>
                <TenderPrivateFilePreview
                  heading={
                    <p className="text-muted-foreground text-xs">
                      <bdi dir="auto">{member.name}</bdi> · <bdi dir="auto">{member.role}</bdi>
                    </p>
                  }
                  copy={previewCopy}
                  fileLabel={interpolate(copy.cvFor, { name: member.name })}
                  fileUrl={`/api/tenders/${encodeURIComponent(tenderId)}/bids/${encodeURIComponent(receipt.recordId)}/team-members/${encodeURIComponent(member.memberId)}/cv`}
                  locale={locale}
                />
              </div>
            ))}
            {initialBid.revision && !revisionSubmitted ? (
              <section className="mt-4 space-y-3 border-t pt-4">
                <div>
                  <p className="font-medium">{copy.reviseTechnicalTitle}</p>
                  <p className="text-muted-foreground mt-1">{initialBid.financialEnvelopeId ? copy.reviseTechnicalDescription : copy.reviseTechnicalMissingFinancialDescription}</p>
                </div>
                {revisionFileId ? (
                  <p className="text-muted-foreground text-xs break-all">{interpolate(copy.revisionTechnicalVersion, { id: revisionFileId })}</p>
                ) : (
                  <form onSubmit={uploadRevisionTechnical} className="flex flex-wrap items-end gap-3">
                    <label className="grid gap-1 text-sm">{copy.chooseFile}<FileDropInput name="revision-technical-file" type="file" required disabled={revisionPending} onChange={() => markDirty(revisionDirtyKey)} /></label>
                    <Button type="submit" variant="outline" disabled={revisionPending}>{revisionPending ? copy.uploading : copy.uploadRevisionTechnical}</Button>
                  </form>
                )}
                {revisionFinancialId ? (
                  <p className="text-muted-foreground text-xs">{copy.revisionFinancialUploaded}</p>
                ) : (
                  <form onSubmit={uploadRevisionFinancial} className="flex flex-wrap items-end gap-3">
                    <label className="grid gap-1 text-sm">{initialBid.financialEnvelopeId ? copy.revisionFinancialOptional : copy.revisionFinancialRequired}<FileDropInput name="revision-financial-file" type="file" required disabled={revisionPending} onChange={() => markDirty(revisionDirtyKey)} /></label>
                    <Button type="submit" variant="outline" disabled={revisionPending}>{revisionPending ? copy.uploading : copy.uploadRevisionFinancial}</Button>
                  </form>
                )}
                {revisionFileId && (revisionFinancialId || financialId) ? <Button type="button" onClick={submitRevision} disabled={revisionPending}>{revisionPending ? copy.submitting : copy.submitRevision}</Button> : null}
              </section>
            ) : null}
          </div>
        ) : (
          <>
            {(["financial", "technical"] as const).map((envelope) => {
              if (envelope === "financial" && boqMode !== "file")
                return (
                  <BoqPricing
                    key="financial-boq"
                    tenderId={tenderId}
                    locale={locale}
                    disabled={pendingSubmit}
                    existingFinancialId={initialBid.financialEnvelopeId}
                    onMode={setBoqMode}
                    onSealed={setFinancialId}
                    onDirty={(dirty) => (dirty ? markDirty(boqDirtyKey) : clearDirty(boqDirtyKey))}
                  />
                );
              const fileVersionId = envelope === "technical" ? technicalId : financialId;
              let uploadLabel: string = envelope === "technical" ? copy.uploadTechnical : copy.uploadFinancial;
              if (pendingEnvelope === envelope) uploadLabel = copy.uploading;
              return (
                <form
                  key={envelope}
                  onSubmit={(event) => upload(envelope, event)}
                  className="space-y-2 rounded-md border p-3"
                >
                  <div className="space-y-2">
                    <p className="text-sm font-medium">{envelope === "technical" ? copy.technical : copy.financial}</p>
                    {fileVersionId ? (
                      <div>
                        <span className="text-muted-foreground block text-xs font-normal break-all">
                          {envelope === "technical" ? copy.savedVersion : copy.sealedEnvelope}: <bdi dir="ltr">{fileVersionId}</bdi>
                        </span>
                        {envelope === "technical" ? (
                          <div className="mt-2">
                            <TenderPrivateFilePreview
                              copy={previewCopy}
                              fileLabel={interpolate(copy.draftPreviewLabel, { file: copy.technical })}
                              fileUrl={`/api/tenders/${encodeURIComponent(tenderId)}/bids/my/evidence/${encodeURIComponent(fileVersionId)}/download`}
                              locale={locale}
                            />
                          </div>
                        ) : null}
                      </div>
                    ) : (
                      <>
                        <label htmlFor={`bid-${envelope}-file`} className="text-sm">
                          {copy.chooseFile}
                        </label>
                        <FileDropInput
                          id={`bid-${envelope}-file`}
                          name="file"
                          type="file"
                          required
                          disabled={uncertainEnvelope === envelope || pendingEnvelope !== null || pendingSubmit}
                          onChange={() => markDirty(draftDirtyKey)}
                        />
                      </>
                    )}
                  </div>
                  {!fileVersionId && uncertainEnvelope !== envelope ? (
                    <Button
                      type="submit"
                      size="sm"
                      variant="outline"
                      disabled={pendingEnvelope !== null || pendingSubmit}
                    >
                      {uploadLabel}
                    </Button>
                  ) : null}
                </form>
              );
            })}
            <section className="space-y-3 rounded-md border p-3" aria-label={copy.namedTeam}>
              <div>
                <p className="text-sm font-medium">{copy.proposedTeam}</p>
                <p className="text-muted-foreground text-xs">{copy.teamIntro}</p>
              </div>
              {teamMembers.map((member) => (
                <form
                  key={member.memberId}
                  onSubmit={(event) => uploadTeamCv(member.memberId, event)}
                  className="grid gap-2 rounded-md border p-3 sm:grid-cols-2"
                >
                  <label className="grid gap-1 text-sm">
                    {copy.name}
                    <input
                      required
                      disabled={Boolean(member.cvFileVersionId) || teamUpload !== null || pendingSubmit}
                      value={member.name}
                      onChange={(event) => {
                        markDirty(draftDirtyKey);
                        setTeamMembers((items) =>
                          items.map((item) =>
                            item.memberId === member.memberId ? { ...item, name: event.target.value } : item,
                          ),
                        );
                      }}
                      className="bg-background h-9 rounded-md border px-3"
                    />
                  </label>
                  {member.cvFileVersionId ? (
                    <div className="sm:col-span-2">
                      <TenderPrivateFilePreview
                        copy={previewCopy}
                        fileLabel={interpolate(copy.draftPreviewLabel, { file: interpolate(copy.cvFor, { name: member.name }) })}
                        fileUrl={`/api/tenders/${encodeURIComponent(tenderId)}/bids/my/evidence/${encodeURIComponent(member.cvFileVersionId)}/download`}
                        locale={locale}
                      />
                    </div>
                  ) : null}
                  <label className="grid gap-1 text-sm">
                    {copy.role}
                    <input
                      required
                      disabled={Boolean(member.cvFileVersionId) || teamUpload !== null || pendingSubmit}
                      value={member.role}
                      onChange={(event) => {
                        markDirty(draftDirtyKey);
                        setTeamMembers((items) =>
                          items.map((item) =>
                            item.memberId === member.memberId ? { ...item, role: event.target.value } : item,
                          ),
                        );
                      }}
                      className="bg-background h-9 rounded-md border px-3"
                    />
                  </label>
                  {member.cvFileVersionId ? (
                    <p className="text-muted-foreground text-xs sm:col-span-2">
                      {interpolate(copy.cvSaved, { id: member.cvFileVersionId })}
                    </p>
                  ) : (
                    <div className="space-y-2 sm:col-span-2">
                      <FileDropInput
                        aria-label={interpolate(copy.cvFor, { name: member.name || copy.namedTeam })}
                        name="team-cv"
                        type="file"
                        required
                        disabled={teamUpload !== null || pendingSubmit}
                        onChange={() => markDirty(draftDirtyKey)}
                      />
                      <Button type="submit" size="sm" variant="outline" disabled={teamUpload !== null || pendingSubmit}>
                        {teamUpload === member.memberId ? copy.uploadCv : copy.saveCv}
                      </Button>
                    </div>
                  )}
                </form>
              ))}
              <Button type="button" size="sm" variant="outline" onClick={addTeamMember} disabled={teamUpload !== null || pendingSubmit}>
                {copy.addMember}
              </Button>
            </section>
            <Button
              type="button"
              onClick={submit}
              disabled={!technicalId || !financialId || pendingSubmit || pendingEnvelope !== null}
            >
              {pendingSubmit ? copy.submitting : copy.submit}
            </Button>
          </>
        )}
        {uncertainEnvelope ? (
          <Button type="button" variant="outline" onClick={() => window.location.reload()}>
            {copy.refreshDraft}
          </Button>
        ) : null}
        {message ? (
          <p role="status" className="text-muted-foreground text-sm">
            {message}
          </p>
        ) : null}
      </CardContent>
    </Card>
    {initialBid.status === "submitted" && initialBid.receipt && initialBid.revision ? <TenderAlternatives
      tenderId={tenderId} bidId={initialBid.revision.currentBidId} bidVersion={initialBid.revision.currentBidVersion}
      locale={locale} timeZone={timeZone} mode="contractor" alternativesAllowed={alternativesAllowed}
    /> : null}
    </div>
  );
}
