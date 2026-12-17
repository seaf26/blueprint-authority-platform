"use client";

import { useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { type Blocker, BlockerHelp } from "@/components/blocker-help";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import type { TenderWorkField } from "@/server/auth/dashboard-data.mjs";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import { projectDateTimeInputToIso } from "@/lib/i18n/project-date-time.mjs";
import { ProjectTimeZoneNote } from "@/lib/i18n/project-time-zone-note";
import { tenderBlockerCopy } from "@/lib/i18n/tender-blocker-copy";

import { BoqChoice } from "./boq-sheet-builder";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MIME = /^[A-Za-z0-9!#$&^_.+-]+\/[A-Za-z0-9!#$&^_.+-]+$/;
const BASE_EVIDENCE_KINDS = [
  "companyRegistration",
  "projectHistory",
  "employeeCount",
  "equipment",
  "financialStatements",
  "solvencyLetter",
] as const;

type ProjectDocument = {
  id: string;
  kind: "boq" | "conditions" | "specifications" | "penaltyRules";
  title: string;
  version: number;
  isCurrent: boolean;
  fileVersionId: string;
  filename: string;
  mediaType: string;
};
type PublicationCopy = { [Key in keyof typeof dashboardMessages.en.tenderPublication]: string };
type Props = {
  projectId: string;
  workFields: TenderWorkField[];
  documents: ProjectDocument[];
  locale: DashboardLocale;
  timeZone: string;
  copy: PublicationCopy;
};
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

function localDateToIso(value: FormDataEntryValue | null, timeZone: string): string | null {
  if (typeof value !== "string" || value.length === 0) return null;
  return projectDateTimeInputToIso(value, timeZone)?.replace(/\.\d{3}Z$/, "+00:00") ?? null;
}

function parseEvidenceFormats(
  value: FormDataEntryValue | null,
  bidBondRequired: boolean,
): Record<string, string[]> | null {
  if (typeof value !== "string") return null;
  const requiredKinds = bidBondRequired ? [...BASE_EVIDENCE_KINDS, "bidBond"] : BASE_EVIDENCE_KINDS;
  const allowedKinds = new Set<string>(requiredKinds);
  const formats: Record<string, string[]> = {};
  for (const line of value
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean)) {
    const [kind, rawFormats, ...extra] = line.split(":");
    const parsed =
      rawFormats
        ?.split(",")
        .map((item) => item.trim())
        .filter(Boolean) ?? [];
    if (
      extra.length > 0 ||
      !allowedKinds.has(kind ?? "") ||
      parsed.length === 0 ||
      parsed.some((item) => !MIME.test(item)) ||
      new Set(parsed).size !== parsed.length ||
      formats[kind]
    )
      return null;
    formats[kind] = parsed;
  }
  return Object.keys(formats).length === requiredKinds.length && requiredKinds.every((kind) => formats[kind])
    ? formats
    : null;
}

function parseEvidenceExpiryRequirements(data: FormData, bidBondRequired: boolean): Record<string, boolean> {
  const requiredKinds = bidBondRequired ? [...BASE_EVIDENCE_KINDS, "bidBond"] : BASE_EVIDENCE_KINDS;
  return Object.fromEntries(
    requiredKinds.map((kind) => [kind, data.has(`expiry-required-${kind}`)]),
  ) as Record<string, boolean>;
}

/** Where on this form each document kind is chosen. */
const DOCUMENT_FIELD: Record<string, string> = {
  boq: "#boq-version",
  conditions: "#condition-versions",
  specifications: "#specification-versions",
  penaltyRules: "#penalty-rules-version",
};

/**
 * Owner decision 17 Dec 2026: each publication blocker says why in plain words. An unfrozen design package is fixed
 * by the consultant project director (BlockerHelp names and tells them); everything else is on this form, so the
 * button jumps to the field.
 */
function toBlocker(blocker: PublicationBlocker, projectId: string, locale: DashboardLocale, documents: ProjectDocument[]): Blocker {
  const why = tenderBlockerCopy[locale].publish;
  const file = blocker.fileVersionId ? documents.find((item) => item.fileVersionId === blocker.fileVersionId) : undefined;
  switch (blocker.type) {
    case "design-freeze-not-current": {
      const discipline = blocker.discipline && blocker.discipline !== "unknown" ? blocker.discipline : null;
      return {
        kind: "design.package-not-frozen",
        label: discipline ? (why.disciplines[discipline] ?? discipline) : undefined,
        reason: discipline ? why.designNotFrozen : why.designNotFrozenAny,
        fixHref: `/dashboard/projects/${encodeURIComponent(projectId)}/design`,
      };
    }
    case "work-field-unavailable":
      return { reason: why.workField, fixHref: "#work-field-id" };
    case "file-version-unavailable":
      return {
        label: file?.filename,
        reason: why.fileUnavailable,
        fixHref: DOCUMENT_FIELD[blocker.kind ?? file?.kind ?? ""] ?? "#tender-documents",
      };
    case "file-version-duplicated":
      return { label: file?.filename, reason: why.duplicated, fixHref: "#tender-documents" };
    case "boq-file-version-required":
      return { reason: why.boq, fixHref: "#boq-version" };
    case "conditions-file-versions-required":
      return { reason: why.conditions, fixHref: "#condition-versions" };
    case "specification-file-versions-required":
      return { reason: why.specifications, fixHref: "#specification-versions" };
    case "bid-bond-requirement-incomplete":
      return { reason: why.bond, fixHref: "#bid-bond-required" };
    case "prequalification-evidence-formats-incomplete":
      return { reason: why.evidenceFormats, fixHref: "#evidence-formats" };
    case "prequalification-evidence-expiry-requirements-incomplete":
      return { reason: why.evidenceExpiry, fixHref: "#evidence-expiry-requirements" };
    case "invalid-prequalification-window":
      return { reason: why.dates, fixHref: "#initial-deadline" };
    case "section-ref-invalid":
      return { reason: why.sectionRef, fixHref: "#tender-scope-kind" };
    default:
      return { reason: why.unknown };
  }
}

export function TenderPublicationForm({ projectId, workFields, documents, locale, timeZone, copy }: Props) {
  const router = useRouter();
  const draftKey = `tender:publication:${projectId}`;
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const commandRef = useRef<{ fingerprint: string; id: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [requiresBidBond, setRequiresBidBond] = useState(false);
  const [scopeKind, setScopeKind] = useState<"full_project" | "sections">("full_project");
  const [status, setStatus] = useState<FormStatus>({ kind: "idle" });
  // Spec 358: the BOQ is built here or picked from Project Documents; a sheet used in the tender adds a new file.
  const [boqDocuments, setBoqDocuments] = useState(documents);
  const [boqId, setBoqId] = useState("");

  async function uploadBoq(kind: "boq", file: File): Promise<{ ok: true; fileVersionId: string } | { ok: false; denied: boolean }> {
    const csrf = csrfToken();
    if (!csrf) return { ok: false, denied: false };
    const title = file.name.replace(/\.[^.]+$/, "").slice(0, 255) || file.name.slice(0, 255);
    const previous = boqDocuments.find((item) => item.kind === kind && item.title === title && item.isCurrent);
    const documentId = previous?.id ?? crypto.randomUUID();
    const body = new FormData();
    body.set("commandId", crypto.randomUUID());
    body.set("documentId", documentId);
    body.set("kind", kind);
    body.set("title", title);
    body.set("expectedVersion", String(previous?.version ?? 0));
    body.set("file", file, file.name);
    try {
      const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/documents`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "X-CSRF-Token": csrf },
        body,
      });
      const result = await response.json();
      if (result?.status !== "uploaded") return { ok: false, denied: result?.status === "denied" };
      const listed = await fetch(`/api/projects/${encodeURIComponent(projectId)}/documents`, { credentials: "same-origin", cache: "no-store" })
        .then((reply) => reply.json())
        .catch(() => null);
      const list = Array.isArray(listed?.documents) ? (listed.documents as ProjectDocument[]) : null;
      if (list) setBoqDocuments(list);
      const created = list?.find((item) => item.id === documentId && item.isCurrent);
      return created ? { ok: true, fileVersionId: created.fileVersionId } : { ok: false, denied: false };
    } catch {
      return { ok: false, denied: false };
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const csrf = csrfToken();
    if (!csrf) {
      setStatus({ kind: "message", text: copy.sessionRestore });
      return;
    }
    const data = new FormData(event.currentTarget);
    const formats = parseEvidenceFormats(data.get("evidence-formats"), requiresBidBond);
    const expiryRequirements = parseEvidenceExpiryRequirements(data, requiresBidBond);
    const prequalificationInitialDeadline = localDateToIso(data.get("initial-deadline"), timeZone);
    const prequalificationResubmissionDeadline = localDateToIso(data.get("resubmission-deadline"), timeZone);
    const resubmissionRule = data.get("resubmission-rule");
    const clarificationDeadlineInput = data.get("clarification-deadline");
    const clarificationDeadline = localDateToIso(clarificationDeadlineInput, timeZone);
    const bidDeadline = localDateToIso(data.get("bid-deadline"), timeZone);
    const openingAt = localDateToIso(data.get("opening-at"), timeZone);
    const specifications = versionIds(data.getAll("specification-versions"));
    const conditions = versionIds(data.getAll("condition-versions"));
    const rawSectionRefs = data.get("section-refs");
    const sectionReference = typeof rawSectionRefs === "string" ? rawSectionRefs.trim() : "";
    const sectionRefs = scopeKind === "sections" && sectionReference ? [sectionReference] : [];
    const boq = data.get("boq-version");
    const penaltyRules = data.get("penalty-rules-version");
    const workFieldId = data.get("work-field-id");
    const proposedPenaltyText = data.get("proposed-terms");
    const bondText = data.get("bid-bond-terms");

    if (clarificationDeadlineInput && !clarificationDeadline) {
      setStatus({ kind: "message", text: dashboardMessages[locale].projectTimeInputInvalid });
      return;
    }

    if (
      typeof workFieldId !== "string" ||
      !UUID.test(workFieldId) ||
      sectionRefs.some((reference) => reference.length > 128) ||
      (scopeKind === "sections" && sectionRefs.length !== 1) ||
      typeof boq !== "string" ||
      !UUID.test(boq) ||
      (penaltyRules !== null && (typeof penaltyRules !== "string" || (penaltyRules !== "" && !UUID.test(penaltyRules)))) ||
      specifications === null ||
      conditions === null ||
      typeof proposedPenaltyText !== "string" ||
      !proposedPenaltyText.trim() ||
      !prequalificationInitialDeadline ||
      !prequalificationResubmissionDeadline ||
      (resubmissionRule !== "not_allowed" && resubmissionRule !== "after_fail_until_deadline") ||
      !bidDeadline ||
      !openingAt ||
      formats === null ||
      (requiresBidBond && (typeof bondText !== "string" || !bondText.trim()))
    ) {
      setStatus({
        kind: "message",
        text: copy.formInvalid,
      });
      return;
    }

    const payload = {
      workFieldId,
      scope: { kind: scopeKind, sectionRefs },
      boqFileVersionId: boq,
      penaltyRulesFileVersionId: typeof penaltyRules === "string" && penaltyRules !== "" ? penaltyRules : null,
      specificationFileVersionIds: specifications,
      conditionFileVersionIds: conditions,
      proposedPenaltyText: proposedPenaltyText.trim(),
      bidBondRequired: requiresBidBond,
      alternativesAllowed: data.get("alternativesAllowed") === "on",
      bidBondRequirementText: requiresBidBond && typeof bondText === "string" ? bondText.trim() : null,
      requiredEvidenceFormats: formats,
      requiredEvidenceExpiry: expiryRequirements,
      prequalification: {
        initialDeadline: prequalificationInitialDeadline,
        resubmissionDeadline: prequalificationResubmissionDeadline,
        resubmissionRule,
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
        clearDirty(draftKey);
        setStatus({ kind: "published", packageNumber: result.packageNumber, tenderId: result.tenderId });
        router.refresh();
      } else if (result?.status === "blocked" && Array.isArray(result.blockers)) {
        setStatus({ kind: "blocked", blockers: result.blockers });
      } else if (result?.status === "denied") {
        setStatus({
          kind: "message",
          text: copy.denied,
        });
      } else if (result?.status === "unauthenticated") {
        setStatus({ kind: "message", text: copy.sessionExpired });
      } else if (result?.status === "conflict") {
        commandRef.current = null;
        setStatus({
          kind: "message",
          text: copy.conflict,
        });
      } else {
        setStatus({ kind: "message", text: copy.publishFailed });
      }
    } catch {
      setStatus({ kind: "message", text: copy.network });
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      className="space-y-6"
      dir={locale === "ar" ? "rtl" : "ltr"}
      lang={locale}
      onChange={() => markDirty(draftKey)}
      onSubmit={submit}
    >
      {hasUnsavedChanges ? <p className="text-muted-foreground text-sm" role="status">{copy.unsavedStatus}</p> : null}
      <fieldset disabled={pending} className="contents">
      <Card>
        <CardHeader>
          <CardTitle>{copy.scopeTitle}</CardTitle>
          <CardDescription>{copy.scopeDescription}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <ProjectTimeZoneNote locale={locale} timeZone={timeZone} className="text-muted-foreground text-sm sm:col-span-2" />
          <label className="grid gap-2 text-sm font-medium" htmlFor="work-field-id">
            {copy.workField}
            <select
              id="work-field-id"
              name="work-field-id"
              required
              className="border-input bg-background h-9 w-full rounded-lg border px-3 text-sm"
            >
              <option value="">{copy.chooseWorkField}</option>
              {workFields.map((field) => (
                <option key={field.id} value={field.id}>
                  {field.label} ({field.code})
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-start gap-3 rounded-lg border p-4 text-sm">
            <input name="alternativesAllowed" type="checkbox" className="mt-1 accent-primary size-4" />
            <span>{copy.alternativesAllowed}<span className="text-muted-foreground mt-1 block font-normal">{copy.alternativesAllowedHelp}</span></span>
          </label>
          <label className="grid gap-2 text-sm font-medium" htmlFor="tender-scope-kind">
            {copy.scope}
            <select
              id="tender-scope-kind"
              name="tender-scope-kind"
              value={scopeKind}
              onChange={(event) => setScopeKind(event.target.value as "full_project" | "sections")}
              className="border-input bg-background h-9 w-full rounded-lg border px-3 text-sm"
            >
              <option value="full_project">{copy.fullProject}</option>
              <option value="sections">{copy.oneSection}</option>
            </select>
          </label>
          {scopeKind === "sections" ? (
            <label className="grid gap-2 text-sm font-medium" htmlFor="section-refs">
              {copy.sectionReference}
              <Input
                id="section-refs"
                name="section-refs"
                required
                maxLength={128}
                autoComplete="off"
                placeholder={copy.sectionPlaceholder}
                aria-describedby="section-refs-help"
              />
              <span id="section-refs-help" className="text-muted-foreground font-normal">
                {copy.sectionHelp}
              </span>
            </label>
          ) : null}
        </CardContent>
      </Card>

      <Card id="tender-documents">
        <CardHeader>
          <CardTitle>{copy.documentsTitle}</CardTitle>
          <CardDescription>{copy.documentsDescription}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <input type="hidden" name="boq-version" value={boqId} />
          <BoqChoice
            anchorId="boq-version"
            label={copy.boq}
            projectId={projectId}
            locale={locale}
            selectedFileVersionId={boqId}
            upload={uploadBoq}
            onUse={(fileVersionId) => {
              setBoqId(fileVersionId);
              markDirty(draftKey);
            }}
            uploadSlot={
              <Field id="boq-version-select" label={copy.chooseBoq}>
                <select
                  id="boq-version-select"
                  value={boqId}
                  onChange={(event) => setBoqId(event.target.value)}
                  className="border-input bg-background h-9 w-full rounded-lg border px-3 text-sm"
                >
                  <option value="">{copy.chooseBoq}</option>
                  {boqDocuments
                    .filter((item) => item.kind === "boq" && item.isCurrent)
                    .map((item) => (
                      <option key={item.fileVersionId} value={item.fileVersionId}>
                        {item.title} · v{item.version} · {item.filename}
                      </option>
                    ))}
                </select>
              </Field>
            }
          />
          <Field id="penalty-rules-version" label={copy.penaltyRules}>
            <select
              id="penalty-rules-version"
              name="penalty-rules-version"
              className="border-input bg-background h-9 w-full rounded-lg border px-3 text-sm"
            >
              <option value="">{copy.penaltyRulesOptional}</option>
              {documents
                .filter((item) => item.kind === "penaltyRules" && item.isCurrent)
                .map((item) => (
                  <option key={item.fileVersionId} value={item.fileVersionId}>
                    {item.title} · v{item.version} · {item.filename}
                  </option>
                ))}
            </select>
            <p className="text-muted-foreground text-sm">{copy.penaltyRulesHelp}</p>
          </Field>
          <Field id="specification-versions" label={copy.specifications}>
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
          <Field id="condition-versions" label={copy.conditions}>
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
          <CardTitle>{copy.termsTitle}</CardTitle>
          <CardDescription>{copy.termsDescription}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <Field id="proposed-terms" label={copy.proposedTerms}>
            <Textarea
              id="proposed-terms"
              name="proposed-terms"
              required
              maxLength={10000}
              placeholder={copy.proposedTermsPlaceholder}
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
            {copy.requireBond}
          </label>
          {requiresBidBond ? (
            <Field id="bid-bond-terms" label={copy.bondTerms}>
              <Textarea id="bid-bond-terms" name="bid-bond-terms" required maxLength={10000} />
            </Field>
          ) : null}
          <Field id="evidence-formats" label={copy.evidenceFormats}>
            <Textarea
              id="evidence-formats"
              name="evidence-formats"
              required
              dir="ltr"
              placeholder={copy.evidenceFormatsPlaceholder}
            />
          </Field>
          <p className="text-muted-foreground text-sm">{copy.evidenceFormatsHelp}</p>
          <Field id="evidence-expiry-requirements" label={copy.evidenceExpiryRequirements}>
            <div id="evidence-expiry-requirements" className="grid gap-2 sm:grid-cols-2">
              {(requiresBidBond ? [...BASE_EVIDENCE_KINDS, "bidBond"] : BASE_EVIDENCE_KINDS).map((kind) => (
                <label className="flex items-center gap-3 rounded-lg border px-3 py-2 text-sm" key={kind}>
                  <input
                    type="checkbox"
                    name={`expiry-required-${kind}`}
                    className="accent-primary size-4"
                  />
                  {dashboardMessages[locale].opportunities.evidenceLabels[
                    kind as keyof typeof dashboardMessages.en.opportunities.evidenceLabels
                  ] ?? kind}
                </label>
              ))}
            </div>
          </Field>
          <p className="text-muted-foreground text-sm">{copy.evidenceExpiryRequirementsHelp}</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{copy.deadlinesTitle}</CardTitle>
          <CardDescription>{copy.deadlinesDescription}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field id="initial-deadline" label={copy.initialDeadline}>
            <Input id="initial-deadline" name="initial-deadline" type="datetime-local" required />
          </Field>
          <Field id="resubmission-deadline" label={copy.resubmissionDeadline}>
            <Input id="resubmission-deadline" name="resubmission-deadline" type="datetime-local" required />
          </Field>
          <Field id="resubmission-rule" label={copy.resubmissionRule}>
            <select
              id="resubmission-rule"
              name="resubmission-rule"
              required
              className="border-input bg-background h-9 w-full rounded-lg border px-3 text-sm"
            >
              <option value="not_allowed">{copy.resubmissionNotAllowed}</option>
              <option value="after_fail_until_deadline">{copy.resubmissionAfterFail}</option>
            </select>
          </Field>
          <Field id="clarification-deadline" label={copy.clarificationDeadline}>
            <Input id="clarification-deadline" name="clarification-deadline" type="datetime-local" />
          </Field>
          <Field id="bid-deadline" label={copy.bidDeadline}>
            <Input id="bid-deadline" name="bid-deadline" type="datetime-local" required />
          </Field>
          <Field id="opening-at" label={copy.openingAt}>
            <Input id="opening-at" name="opening-at" type="datetime-local" required />
          </Field>
        </CardContent>
      </Card>

      {status.kind === "published" ? (
        <Card role="status">
          <CardHeader>
            <CardTitle>{copy.published}</CardTitle>
            <CardDescription>
              {status.packageNumber} · {interpolate(copy.tenderId, { id: status.tenderId })}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              type="button"
              variant="outline"
              onClick={() => router.push(`/dashboard/tenders/${encodeURIComponent(status.tenderId)}/opening`)}
            >
              {copy.configureOpening}
            </Button>
          </CardContent>
        </Card>
      ) : null}
      {status.kind === "blocked" ? (
        <BlockerHelp
          projectId={projectId}
          blockers={status.blockers.map((blocker) => toBlocker(blocker, projectId, locale, documents))}
          notify
          title={copy.blockersTitle}
          intro={tenderBlockerCopy[locale].publish.intro}
        />
      ) : null}
      {status.kind === "message" ? (
        <p role="alert" className="text-destructive text-sm">
          {status.text}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending || status.kind === "published"}>
          {pending ? copy.publishing : copy.publish}
        </Button>
        <p className="text-muted-foreground text-xs">
          {copy.apiNotice}
        </p>
      </div>
      </fieldset>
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
