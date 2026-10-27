"use client";

import { useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { buildHandoverRevisionPayload } from "@/lib/contract-handover-revision.mjs";
import type { ContractSiteHandoverResult } from "@/server/auth/dashboard-data.mjs";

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
};

const roleLabels: Record<string, string> = {
  "owner-project-manager": "Owner Project Manager",
  "contractor-site-manager": "Contractor Site Manager",
  "execution-resident-engineer": "Resident Engineer",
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

export function SiteHandoverPanel({ result, signerRole, contractId, contractBusinessVersion, eligibleSigners }: Props) {
  const router = useRouter();
  const handover = result.handover;
  const commandId = useRef("");
  const attachmentCommandId = useRef("");
  const revisionCommandId = useRef("");
  const createCommandId = useRef("");
  const [pending, setPending] = useState(false);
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

  async function sign() {
    if (!handover || !signerRole) return;
    const csrf = csrfToken();
    if (!csrf) {
      setMessage("Refresh the page to restore the secure session.");
      return;
    }
    commandId.current ||= crypto.randomUUID();
    setPending(true);
    setMessage("");
    try {
      const response = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/site-handovers/${encodeURIComponent(handover.id)}/sign`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
          body: JSON.stringify({ commandId: commandId.current, expectedHandoverVersion: handover.businessVersion }),
        },
      );
      const body = await response.json().catch(() => null);
      if (!response.ok || body?.status !== "signed") {
        const errors: Record<string, string> = {
          denied: "Only a currently authorized signer for this handover can sign it.",
          conflict: "This handover changed. Refresh the page and review the current version.",
          blocked: "The contract is not active, so this handover cannot be signed.",
          inaccessible: "The handover is no longer available to your account.",
          unavailable: "The sign-off could not be recorded. Keep this page open and retry.",
        };
        setMessage(errors[body?.status] ?? "The sign-off could not be recorded. Refresh and try again.");
        return;
      }
      commandId.current = "";
      setMessage("Your sign-off was recorded for this exact handover version.");
      router.refresh();
    } catch {
      setMessage("The sign-off result is not confirmed. Retry to safely check the same command.");
    } finally {
      setPending(false);
    }
  }

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!eligibleSigners) return;
    const csrf = csrfToken();
    if (!csrf) {
      setCreateMessage("Refresh the page to restore the secure session.");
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
      setCreateMessage("Complete the handover fields, dates, and currently eligible signers before recording.");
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
          denied: "Only the currently appointed Resident Engineer can record this handover.",
          conflict: "The contract or handover changed. Refresh and confirm the current version before retrying.",
          invalid: "The handover details or selected signers are no longer valid. Refresh and review them.",
          inaccessible: "The contract is no longer available to your account.",
          unavailable: "The handover result is not confirmed. Retry safely with the same details.",
        };
        setCreateMessage(errors[body?.status] ?? "The handover could not be recorded. Refresh and try again.");
        return;
      }
      createCommandId.current = "";
      setCreateMessage("The exact handover version was recorded. Add private evidence before any party signs.");
      router.refresh();
    } catch {
      setCreateMessage("The handover result is not confirmed. Retry safely with the same details.");
    } finally {
      setCreatePending(false);
    }
  }

  async function uploadAttachment() {
    if (!handover || !attachmentFile || signerRole !== "execution-resident-engineer") return;
    const csrf = csrfToken();
    if (!csrf) {
      setMessage("Refresh the page to restore the secure session.");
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
          denied: "Only the currently appointed Resident Engineer can add handover evidence.",
          conflict: "This handover has changed or signing has started. Refresh and review the current version.",
          inaccessible: "This handover is no longer available to your account.",
          invalid: "Select a valid file and retry.",
          unavailable: "The upload result could not be confirmed. Retry with the same selected file.",
        };
        setMessage(errors[body?.status] ?? "The attachment could not be recorded.");
        return;
      }
      attachmentCommandId.current = "";
      setAttachmentFile(null);
      setMessage("The exact file version was attached to this handover.");
      router.refresh();
    } catch {
      setMessage("The upload result is not confirmed. Retry with the same file to check the original command.");
    } finally {
      setAttachmentPending(false);
    }
  }

  async function revise(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!handover || signerRole !== "execution-resident-engineer") return;
    const csrf = csrfToken();
    if (!csrf) {
      setRevisionMessage("Refresh the page to restore the secure session.");
      return;
    }
    const prepared = buildHandoverRevisionPayload({
      contractRecordVersion: result.contract.recordVersion,
      contractBusinessVersion: handover.contractBusinessVersion,
      handoverVersion: handover.businessVersion,
      ...revisionFields,
    });
    if (prepared.status !== "ready") {
      setRevisionMessage("Complete every field with valid dates; the effective date cannot be before inspection.");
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
          denied: "Only the current appointed Resident Engineer can revise this handover.",
          conflict: "This handover changed. Refresh and review the current version before making a correction.",
          invalid: "The revision could not be accepted. Review the entered details and try again.",
          inaccessible: "The handover is no longer available to your account.",
          unavailable: "The revision result is not confirmed. Keep this page open and retry the same command.",
        };
        setRevisionMessage(errors[body?.status] ?? "The revision could not be recorded. Refresh and try again.");
        return;
      }
      revisionCommandId.current = "";
      setRevisionMessage(
        "A new immutable handover version was recorded. Site is locked until all three parties sign it.",
      );
      router.refresh();
    } catch {
      setRevisionMessage("The revision result is not confirmed. Retry to safely check the same command.");
    } finally {
      setRevisionPending(false);
    }
  }

  let signoffContent: React.ReactNode;
  if (result.contract.state !== "Active") {
    signoffContent = (
      <p className="text-muted-foreground border-t pt-4 text-sm">
        Handover signatures are disabled until the contract is active.
      </p>
    );
  } else if (!signerRole) {
    signoffContent = (
      <p className="text-muted-foreground border-t pt-4 text-sm">
        Your account is not one of the three designated signers for this handover.
      </p>
    );
  } else if (handover?.signatures.some((signature) => signature.roleId === signerRole)) {
    signoffContent = <p className="text-muted-foreground border-t pt-4 text-sm">Your sign-off is already recorded.</p>;
  } else {
    signoffContent = (
      <div className="space-y-2 border-t pt-4">
        <Button onClick={sign} disabled={pending}>
          {pending ? "Recording sign-off…" : "Record my handover sign-off"}
        </Button>
        {message ? (
          <p className="text-muted-foreground text-sm" role="status">
            {message}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <CardTitle>Contract status</CardTitle>
              <CardDescription>
                Site access depends on an active contract and all three handover sign-offs.
              </CardDescription>
            </div>
            <Badge variant={result.contract.siteActivation === "Available" ? "default" : "secondary"}>
              Site {result.contract.siteActivation === "Available" ? "available" : "locked"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <Status label="Contract" value={result.contract.state} />
          <Status label="Programme baseline" value={result.contract.programmeStatus} />
          <Status label="Contract version" value={`v${handover?.contractBusinessVersion ?? "—"}`} />
        </CardContent>
      </Card>

      {handover ? (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <CardTitle>Handover version {handover.businessVersion}</CardTitle>
                <CardDescription>Sign-off applies only to this recorded version.</CardDescription>
              </div>
              <Badge variant="secondary">{handover.signatures.length} of 3 signed</Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Status label="Inspection date" value={handover.inspectionDate} />
              <Status label="Effective date" value={handover.effectiveDate} />
              <Status label="Site conditions" value={handover.siteConditions} />
              <Status label="Constraints" value={handover.constraints} />
              <Status label="Observations" value={handover.observations} />
            </div>
            <div className="space-y-2 border-t pt-4">
              <h2 className="text-sm font-medium">Supporting evidence</h2>
              {handover.attachments.length ? (
                <ul className="space-y-2">
                  {handover.attachments.map((attachment) => (
                    <li key={attachment.fileVersionId} className="rounded-md border p-3 text-sm">
                      <p className="font-medium break-words">{attachment.filename}</p>
                      <p className="text-muted-foreground text-xs">
                        {attachment.mediaType} · recorded {new Date(attachment.recordedAt).toLocaleString()} · exact
                        file version {attachment.fileVersionId}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground text-sm">
                  No evidence files are attached to this handover version.
                </p>
              )}
              {result.contract.state === "Active" &&
              signerRole === "execution-resident-engineer" &&
              handover.signatures.length === 0 ? (
                <div className="space-y-2 rounded-md border p-3">
                  <label className="text-sm font-medium" htmlFor="handover-attachment">
                    Add private evidence before sign-off
                  </label>
                  <input
                    id="handover-attachment"
                    className="block w-full text-sm"
                    type="file"
                    onChange={(event) => {
                      setAttachmentFile(event.currentTarget.files?.[0] ?? null);
                      attachmentCommandId.current = "";
                    }}
                    disabled={attachmentPending}
                  />
                  <Button onClick={uploadAttachment} disabled={attachmentPending || !attachmentFile}>
                    {attachmentPending ? "Uploading…" : "Attach exact file version"}
                  </Button>
                  <p className="text-muted-foreground text-xs">
                    Files are private and locked to this contract and handover version. Attachments close after the
                    first party signs.
                  </p>
                </div>
              ) : null}
              {handover.signatures.length > 0 ? (
                <p className="text-muted-foreground text-xs">
                  This version is read-only for attachments because sign-off has started.
                </p>
              ) : null}
            </div>
            <div className="space-y-2 border-t pt-4">
              <h2 className="text-sm font-medium">Required parties</h2>
              {Object.entries(roleLabels).map(([role, label]) => {
                const signature = handover.signatures.find((item) => item.roleId === role);
                return (
                  <div key={role} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3">
                    <span className="text-sm">{label}</span>
                    <Badge variant={signature ? "default" : "secondary"}>
                      {signature ? `Signed ${new Date(signature.recordedAt).toLocaleString()}` : "Pending"}
                    </Badge>
                  </div>
                );
              })}
            </div>
            {result.contract.state === "Active" && signerRole === "execution-resident-engineer" ? (
              <form className="space-y-4 border-t pt-4" onSubmit={revise}>
                <div className="space-y-1">
                  <h2 className="text-sm font-medium">Revise this handover</h2>
                  <p className="text-muted-foreground text-sm">
                    A correction creates a new immutable version. Prior signatures remain on the prior version, and Site
                    relocks until all three designated parties sign the new exact version.
                  </p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label
                    className="flex flex-col gap-1 text-sm font-medium"
                    htmlFor="handover-revision-inspection-date"
                  >
                    Inspection date
                    <input
                      id="handover-revision-inspection-date"
                      className="rounded-md border bg-transparent px-3 py-2 text-sm"
                      type="date"
                      value={revisionFields.inspectionDate}
                      onChange={(event) =>
                        setRevisionFields((fields) => ({ ...fields, inspectionDate: event.currentTarget.value }))
                      }
                      disabled={revisionPending}
                      required
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-sm font-medium" htmlFor="handover-revision-effective-date">
                    Effective date
                    <input
                      id="handover-revision-effective-date"
                      className="rounded-md border bg-transparent px-3 py-2 text-sm"
                      type="date"
                      value={revisionFields.effectiveDate}
                      onChange={(event) =>
                        setRevisionFields((fields) => ({ ...fields, effectiveDate: event.currentTarget.value }))
                      }
                      disabled={revisionPending}
                      required
                    />
                  </label>
                </div>
                <label className="flex flex-col gap-1 text-sm font-medium" htmlFor="handover-revision-site-conditions">
                  Site conditions
                  <textarea
                    id="handover-revision-site-conditions"
                    className="min-h-24 rounded-md border bg-transparent px-3 py-2 text-sm"
                    value={revisionFields.siteConditions}
                    onChange={(event) =>
                      setRevisionFields((fields) => ({ ...fields, siteConditions: event.currentTarget.value }))
                    }
                    disabled={revisionPending}
                    maxLength={10000}
                    required
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm font-medium" htmlFor="handover-revision-constraints">
                  Constraints
                  <textarea
                    id="handover-revision-constraints"
                    className="min-h-24 rounded-md border bg-transparent px-3 py-2 text-sm"
                    value={revisionFields.constraints}
                    onChange={(event) =>
                      setRevisionFields((fields) => ({ ...fields, constraints: event.currentTarget.value }))
                    }
                    disabled={revisionPending}
                    maxLength={10000}
                    required
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm font-medium" htmlFor="handover-revision-observations">
                  Observations
                  <textarea
                    id="handover-revision-observations"
                    className="min-h-24 rounded-md border bg-transparent px-3 py-2 text-sm"
                    value={revisionFields.observations}
                    onChange={(event) =>
                      setRevisionFields((fields) => ({ ...fields, observations: event.currentTarget.value }))
                    }
                    disabled={revisionPending}
                    maxLength={10000}
                    required
                  />
                </label>
                <div className="space-y-2">
                  <Button type="submit" disabled={revisionPending}>
                    {revisionPending ? "Recording revision…" : "Create revised handover version"}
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
                Site access is available after handover even though the programme baseline is still pending.
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>No handover has been recorded</CardTitle>
            <CardDescription>
              An active contract and an appointed Resident Engineer are required before the handover can be created.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {(() => {
              if (result.contract.state !== "Active")
                return (
                  <p className="text-muted-foreground text-sm">
                    Handover creation is unavailable until this contract is active.
                  </p>
                );
              if (!eligibleSigners)
                return (
                  <p className="text-muted-foreground text-sm">
                    Your account is not currently authorized to create a handover for this contract.
                  </p>
                );
              if (
                eligibleSigners.ownerProjectManagers.length === 0 ||
                eligibleSigners.contractorSiteManagers.length === 0
              )
                return (
                  <p className="text-muted-foreground text-sm">
                    A current Owner Project Manager and Contractor Site Manager must be available before recording a
                    handover.
                  </p>
                );
              return (
                <form className="space-y-4" onSubmit={create}>
                  <p className="text-muted-foreground text-sm">
                    Record inspection facts and designate current signers. This does not sign or activate the contract.
                  </p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <HandoverDateInput
                      id="handover-create-inspection-date"
                      label="Inspection date"
                      value={createFields.inspectionDate}
                      disabled={createPending}
                      onChange={(value) => {
                        createCommandId.current = "";
                        setCreateFields((fields) => ({ ...fields, inspectionDate: value }));
                      }}
                    />
                    <HandoverDateInput
                      id="handover-create-effective-date"
                      label="Handover date"
                      value={createFields.effectiveDate}
                      disabled={createPending}
                      onChange={(value) => {
                        createCommandId.current = "";
                        setCreateFields((fields) => ({ ...fields, effectiveDate: value }));
                      }}
                    />
                  </div>
                  <HandoverSignerSelect
                    id="handover-create-owner-pm"
                    label="Owner Project Manager"
                    value={createFields.designatedOwnerProjectManagerId}
                    disabled={createPending}
                    signers={eligibleSigners.ownerProjectManagers}
                    onChange={(value) => {
                      createCommandId.current = "";
                      setCreateFields((fields) => ({ ...fields, designatedOwnerProjectManagerId: value }));
                    }}
                  />
                  <HandoverSignerSelect
                    id="handover-create-contractor-sm"
                    label="Contractor Site Manager"
                    value={createFields.designatedContractorSiteManagerId}
                    disabled={createPending}
                    signers={eligibleSigners.contractorSiteManagers}
                    onChange={(value) => {
                      createCommandId.current = "";
                      setCreateFields((fields) => ({ ...fields, designatedContractorSiteManagerId: value }));
                    }}
                  />
                  {(
                    [
                      ["siteConditions", "Site conditions"],
                      ["constraints", "Constraints"],
                      ["observations", "Observations"],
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
                        setCreateFields((fields) => ({ ...fields, [field]: value }));
                      }}
                    />
                  ))}
                  <div className="space-y-2">
                    <Button type="submit" disabled={createPending}>
                      {createPending ? "Recording handover…" : "Record handover"}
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
      <p className="text-sm font-medium break-words">{value}</p>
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
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  disabled: boolean;
  signers: Array<{ accountId: string; label: string }>;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm font-medium" htmlFor={id}>
      {label}
      <select
        id={id}
        className="rounded-md border bg-transparent px-3 py-2 text-sm"
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
        disabled={disabled}
        required
      >
        <option value="">Select a current {label}</option>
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
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
        disabled={disabled}
        maxLength={10000}
        required
      />
    </label>
  );
}
