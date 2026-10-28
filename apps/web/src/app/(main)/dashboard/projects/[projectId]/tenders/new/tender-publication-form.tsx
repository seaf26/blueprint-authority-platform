"use client";

import { useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { TenderWorkField } from "@/server/auth/dashboard-data.mjs";

const EVIDENCE_FORMAT_KINDS = [
  ["companyRegistration", "Company registration"],
  ["projectHistory", "Project history"],
  ["employeeCount", "Employee count"],
  ["equipment", "Equipment"],
  ["financialStatements", "Financial statements"],
  ["solvencyLetter", "Solvency letter"],
] as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MIME = /^[A-Za-z0-9!#$&^_.+-]+\/[A-Za-z0-9!#$&^_.+-]+$/;

type ProjectDocument = {
  id: string;
  kind: "boq" | "conditions" | "specifications";
  title: string;
  version: number;
  isCurrent: boolean;
  fileVersionId: string;
  filename: string;
  mediaType: string;
};
type Props = { projectId: string; workFields: TenderWorkField[]; documents: ProjectDocument[] };
type PublicationBlocker = { type: string; discipline?: string; kind?: string; fileVersionId?: string };
type FormStatus =
  | { kind: "idle" }
  | { kind: "message"; text: string }
  | { kind: "published"; packageNumber: string; tenderId: string }
  | { kind: "blocked"; blockers: PublicationBlocker[] };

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

function versionIds(values: FormDataEntryValue[]): string[] | null {
  const normalized = values
    .filter((item): item is string => typeof item === "string")
    .flatMap((item) => item.split(/[\n,]/))
    .map((item) => item.trim())
    .filter(Boolean);
  return normalized.length > 0 &&
    normalized.length <= 20 &&
    normalized.every((item) => UUID.test(item)) &&
    new Set(normalized).size === normalized.length
    ? normalized
    : null;
}

function localDateToIso(value: FormDataEntryValue | null): string | null {
  if (typeof value !== "string" || value.length === 0) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString().replace(/\.\d{3}Z$/, "+00:00") : null;
}

function blockerText(blocker: PublicationBlocker): string {
  if (blocker.type === "design-freeze-not-current")
    return `All five Design disciplines must be frozen before a Tender can be published${blocker.discipline ? `; ${blocker.discipline} is not ready` : ""}.`;
  if (blocker.type === "work-field-unavailable")
    return "That work field is no longer active. Refresh and choose an active field.";
  if (blocker.type === "file-version-unavailable")
    return `Document version ${blocker.fileVersionId ?? ""} is not available in this project.`;
  if (blocker.type === "boq-file-version-required") return "Add the exact Bill of Quantities file version.";
  if (blocker.type === "conditions-file-versions-required")
    return "Add at least one exact contract conditions file version.";
  if (blocker.type === "specification-file-versions-required")
    return "Add at least one exact specification file version.";
  if (blocker.type === "prequalification-evidence-formats-incomplete")
    return "Set the allowed file formats for each qualification evidence category.";
  if (blocker.type === "invalid-prequalification-window")
    return "Check the qualification, bid and opening dates. They must be future dates in order.";
  if (blocker.type === "bid-bond-requirement-incomplete")
    return "Add the Owner-provided bond terms or turn off the bid bond requirement.";
  return "The API found a Tender publication requirement that is not ready.";
}

export function TenderPublicationForm({ projectId, workFields, documents }: Props) {
  const router = useRouter();
  const commandRef = useRef<{ fingerprint: string; id: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [requiresBidBond, setRequiresBidBond] = useState(false);
  const [scopeKind, setScopeKind] = useState<"full_project" | "sections">("full_project");
  const [status, setStatus] = useState<FormStatus>({ kind: "idle" });
  const formatKinds: ReadonlyArray<readonly [string, string]> = requiresBidBond
    ? [...EVIDENCE_FORMAT_KINDS, ["bidBond", "Bid bond"] as const]
    : EVIDENCE_FORMAT_KINDS;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const csrf = csrfToken();
    if (!csrf) {
      setStatus({ kind: "message", text: "Refresh this page to restore the secure session." });
      return;
    }
    const data = new FormData(event.currentTarget);
    const formats = Object.fromEntries(
      formatKinds.map(([key]) => {
        const value = data.get(`format-${key}`);
        const parsed =
          typeof value === "string"
            ? value
                .split(/[\n,]/)
                .map((format) => format.trim())
                .filter(Boolean)
            : [];
        return [key, parsed];
      }),
    ) as Record<string, string[]>;
    const prequalificationInitialDeadline = localDateToIso(data.get("initial-deadline"));
    const prequalificationResubmissionDeadline = localDateToIso(data.get("resubmission-deadline"));
    const clarificationDeadline = localDateToIso(data.get("clarification-deadline"));
    const bidDeadline = localDateToIso(data.get("bid-deadline"));
    const openingAt = localDateToIso(data.get("opening-at"));
    const specifications = versionIds(data.getAll("specification-versions"));
    const conditions = versionIds(data.getAll("condition-versions"));
    const rawSectionRefs = data.get("section-refs");
    const sectionRefs =
      scopeKind === "sections" && typeof rawSectionRefs === "string"
        ? rawSectionRefs.split("\n").map((reference) => reference.trim()).filter(Boolean)
        : [];
    const boq = data.get("boq-version");
    const workFieldId = data.get("work-field-id");
    const proposedPenaltyText = data.get("proposed-terms");
    const bondText = data.get("bid-bond-terms");

    if (
      typeof workFieldId !== "string" ||
      !UUID.test(workFieldId) ||
      sectionRefs.some((reference) => reference.length > 128) ||
      new Set(sectionRefs).size !== sectionRefs.length ||
      (scopeKind === "sections" && sectionRefs.length === 0) ||
      typeof boq !== "string" ||
      !UUID.test(boq) ||
      specifications === null ||
      conditions === null ||
      typeof proposedPenaltyText !== "string" ||
      !proposedPenaltyText.trim() ||
      !prequalificationInitialDeadline ||
      !prequalificationResubmissionDeadline ||
      !bidDeadline ||
      !openingAt ||
      formatKinds.some(([key]) => formats[key].length === 0 || formats[key].some((format) => !MIME.test(format))) ||
      (requiresBidBond && (typeof bondText !== "string" || !bondText.trim()))
    ) {
      setStatus({
        kind: "message",
        text: "Complete each required field. Use exact file-version IDs and valid MIME types.",
      });
      return;
    }

    const payload = {
      workFieldId,
      scope: { kind: scopeKind, sectionRefs },
      boqFileVersionId: boq,
      specificationFileVersionIds: specifications,
      conditionFileVersionIds: conditions,
      proposedPenaltyText: proposedPenaltyText.trim(),
      bidBondRequired: requiresBidBond,
      bidBondRequirementText: requiresBidBond && typeof bondText === "string" ? bondText.trim() : null,
      requiredEvidenceFormats: formats,
      prequalification: {
        initialDeadline: prequalificationInitialDeadline,
        resubmissionDeadline: prequalificationResubmissionDeadline,
        clarificationDeadline,
      },
      bidDeadline,
      openingAt,
    };
    const fingerprint = JSON.stringify(payload);
    if (commandRef.current?.fingerprint !== fingerprint) commandRef.current = { fingerprint, id: crypto.randomUUID() };
    setPending(true);
    setStatus({ kind: "idle" });
    try {
      const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/tenders/publish`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, "Idempotency-Key": commandRef.current.id },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (
        result?.status === "published" &&
        typeof result.packageNumber === "string" &&
        typeof result.tenderId === "string"
      ) {
        setStatus({ kind: "published", packageNumber: result.packageNumber, tenderId: result.tenderId });
        router.refresh();
      } else if (result?.status === "blocked" && Array.isArray(result.blockers)) {
        setStatus({ kind: "blocked", blockers: result.blockers });
      } else if (result?.status === "denied") {
        setStatus({
          kind: "message",
          text: "Your current account does not have Tender publication authority for this project.",
        });
      } else if (result?.status === "unauthenticated") {
        setStatus({ kind: "message", text: "Your session expired. Sign in again before publishing." });
      } else if (result?.status === "conflict") {
        commandRef.current = null;
        setStatus({
          kind: "message",
          text: "This command key was already used with different data. Submit the current form again.",
        });
      } else {
        setStatus({ kind: "message", text: "The Tender package was not published. Check the form and retry." });
      }
    } catch {
      setStatus({ kind: "message", text: "The request did not reach the server. Retry with the same form data." });
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="space-y-6" onSubmit={submit}>
      <Card>
        <CardHeader>
          <CardTitle>Package scope</CardTitle>
          <CardDescription>
            Choose a platform-managed work field. Tender publication is available only after every Design discipline is
            frozen.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-2 text-sm font-medium" htmlFor="work-field-id">
            Work field
            <select
              id="work-field-id"
              name="work-field-id"
              required
              className="border-input bg-background h-9 w-full rounded-lg border px-3 text-sm"
            >
              <option value="">Choose a work field</option>
              {workFields.map((field) => (
                <option key={field.id} value={field.id}>
                  {field.label} ({field.code})
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-2 text-sm font-medium" htmlFor="tender-scope-kind">
            Tender scope
            <select
              id="tender-scope-kind"
              name="tender-scope-kind"
              value={scopeKind}
              onChange={(event) => setScopeKind(event.target.value as "full_project" | "sections")}
              className="border-input bg-background h-9 w-full rounded-lg border px-3 text-sm"
            >
              <option value="full_project">Full project</option>
              <option value="sections">One or more sections</option>
            </select>
          </label>
          {scopeKind === "sections" ? (
            <label className="grid gap-2 text-sm font-medium sm:col-span-2" htmlFor="section-refs">
              Section numbers / references
              <Textarea
                id="section-refs"
                name="section-refs"
                required
                rows={3}
                placeholder="Enter one section number or reference per line"
                aria-describedby="section-refs-help"
              />
              <span id="section-refs-help" className="text-muted-foreground font-normal">
                Use the exact references shown in the BOQ. Each section stays a separate Tender package with its own
                package version and bid records.
              </span>
            </label>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Tender documents</CardTitle>
          <CardDescription>
            Choose the current files from this project’s document register. Publishing pins the exact versions you
            select, so later document updates do not change this Tender package.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <Field id="boq-version" label="Bill of Quantities (BOQ)">
            <select
              id="boq-version"
              name="boq-version"
              required
              className="border-input bg-background h-9 w-full rounded-lg border px-3 text-sm"
            >
              <option value="">Choose current BOQ</option>
              {documents
                .filter((item) => item.kind === "boq" && item.isCurrent)
                .map((item) => (
                  <option key={item.fileVersionId} value={item.fileVersionId}>
                    {item.title} · v{item.version} · {item.filename}
                  </option>
                ))}
            </select>
          </Field>
          <Field id="specification-versions" label="Specifications">
            <select
              id="specification-versions"
              name="specification-versions"
              required
              multiple
              size={Math.min(
                6,
                Math.max(2, documents.filter((item) => item.kind === "specifications" && item.isCurrent).length),
              )}
              className="border-input bg-background w-full rounded-lg border px-3 py-2 text-sm"
            >
              {documents
                .filter((item) => item.kind === "specifications" && item.isCurrent)
                .map((item) => (
                  <option key={item.fileVersionId} value={item.fileVersionId}>
                    {item.title} · v{item.version} · {item.filename}
                  </option>
                ))}
            </select>
          </Field>
          <Field id="condition-versions" label="Tender conditions">
            <select
              id="condition-versions"
              name="condition-versions"
              required
              multiple
              size={Math.min(
                6,
                Math.max(2, documents.filter((item) => item.kind === "conditions" && item.isCurrent).length),
              )}
              className="border-input bg-background w-full rounded-lg border px-3 py-2 text-sm"
            >
              {documents
                .filter((item) => item.kind === "conditions" && item.isCurrent)
                .map((item) => (
                  <option key={item.fileVersionId} value={item.fileVersionId}>
                    {item.title} · v{item.version} · {item.filename}
                  </option>
                ))}
            </select>
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Owner-provided terms</CardTitle>
          <CardDescription>
            Enter the Tender wording approved by the Owner. The platform does not calculate rates, periods, penalties,
            or legal terms.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <Field id="proposed-terms" label="Tender and proposed penalty terms">
            <Textarea
              id="proposed-terms"
              name="proposed-terms"
              required
              maxLength={10000}
              placeholder="Owner-provided Tender terms"
            />
          </Field>
          <label className="flex items-center gap-3 text-sm font-medium">
            <input
              id="bid-bond-required"
              type="checkbox"
              checked={requiresBidBond}
              onChange={(event) => setRequiresBidBond(event.target.checked)}
              className="accent-primary size-4"
            />
            Require a bid bond
          </label>
          {requiresBidBond ? (
            <Field id="bid-bond-terms" label="Owner-provided bid bond terms">
              <Textarea id="bid-bond-terms" name="bid-bond-terms" required maxLength={10000} />
            </Field>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            {formatKinds.map(([key, label]) => (
              <Field key={key} id={`format-${key}`} label={`Accepted MIME types for ${label}`}>
                <Input id={`format-${key}`} name={`format-${key}`} required placeholder="Comma-separated MIME types" />
              </Field>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Deadlines</CardTitle>
          <CardDescription>
            These dates are supplied by the Owner; the API checks their order and that they are in the future.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field id="initial-deadline" label="Qualification submission deadline">
            <Input id="initial-deadline" name="initial-deadline" type="datetime-local" required />
          </Field>
          <Field id="resubmission-deadline" label="One allowed resubmission deadline">
            <Input id="resubmission-deadline" name="resubmission-deadline" type="datetime-local" required />
          </Field>
          <Field id="clarification-deadline" label="Clarification deadline (optional)">
            <Input id="clarification-deadline" name="clarification-deadline" type="datetime-local" />
          </Field>
          <Field id="bid-deadline" label="Bid submission deadline">
            <Input id="bid-deadline" name="bid-deadline" type="datetime-local" required />
          </Field>
          <Field id="opening-at" label="Bid opening time">
            <Input id="opening-at" name="opening-at" type="datetime-local" required />
          </Field>
        </CardContent>
      </Card>

      {status.kind === "published" ? (
        <Card role="status">
          <CardHeader>
            <CardTitle>Tender published</CardTitle>
            <CardDescription>
              {status.packageNumber} · Tender ID {status.tenderId}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              type="button"
              variant="outline"
              onClick={() => router.push(`/dashboard/tenders/${encodeURIComponent(status.tenderId)}/opening`)}
            >
              Configure committee and opening
            </Button>
          </CardContent>
        </Card>
      ) : null}
      {status.kind === "blocked" ? (
        <Card role="alert">
          <CardHeader>
            <CardTitle>Publication requirements are not ready</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="list-disc space-y-2 pl-5 text-sm">
              {status.blockers.map((blocker, index) => (
                <li key={`${blocker.type}-${blocker.fileVersionId ?? index}`}>{blockerText(blocker)}</li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
      {status.kind === "message" ? (
        <p role="alert" className="text-destructive text-sm">
          {status.text}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending || status.kind === "published"}>
          {pending ? "Publishing…" : "Publish Tender package"}
        </Button>
        <p className="text-muted-foreground text-xs">
          The API decides whether publication succeeds. A screen submission alone does not publish a Tender.
        </p>
      </div>
    </form>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-2 text-sm font-medium">
      <label htmlFor={id}>{label}</label>
      {children}
    </div>
  );
}
