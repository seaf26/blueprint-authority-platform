"use client";

import { useEffect, useRef, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { type Blocker, BlockerHelp } from "@/components/blocker-help";
import { FileDropInput } from "@/components/file-drop-input";
import { CompanyPicker, type ContractorCompany, loadContractorCompanies } from "@/components/tender/company-picker";
import { OutsideInviteeRows, readyInvitees } from "@/components/tender/outside-invitee-rows";
import type { OutsideInvitee } from "@/components/tender/outside-invitees";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { RequiredMark } from "@/components/ui/required-mark";
import { Textarea } from "@/components/ui/textarea";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import { boqSheetCopy } from "@/lib/i18n/boq-sheet-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import { projectDateTimeInputToIso } from "@/lib/i18n/project-date-time.mjs";
import { ProjectTimeZoneNote } from "@/lib/i18n/project-time-zone-note";
import { tenderAccessCopy } from "@/lib/i18n/tender-access-copy";
import { tenderBlockerCopy } from "@/lib/i18n/tender-blocker-copy";
import { tenderFormCopy } from "@/lib/i18n/tender-form-copy";
import type { TenderWorkField } from "@/server/auth/dashboard-data.mjs";

import { BoqSheetChoice } from "./boq-sheet-choice";

/**
 * New tender, step by step (owner decision 17 Dec 2026): Scope → Documents → Pre-qualification → Dates → Review.
 * The section is picked from a standard list, tender files are uploaded right here (they land in Project Documents),
 * and evidence file types default to PDF + photos instead of a MIME text box. The request sent to the API is the
 * same as before.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BASE_EVIDENCE_KINDS = [
  "companyRegistration",
  "projectHistory",
  "employeeCount",
  "equipment",
  "financialStatements",
  "solvencyLetter",
] as const;
const SECTION_KEYS = [
  "preliminaries",
  "earthworks",
  "concrete",
  "masonry",
  "finishes",
  "mechanical",
  "electrical",
  "plumbing",
  "external",
] as const;
const FILE_TYPES = {
  pdf: ["application/pdf"],
  photo: ["image/jpeg", "image/png"],
  word: ["application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  excel: ["application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
} as const;
type FileTypeKey = keyof typeof FILE_TYPES;
const FILE_TYPE_KEYS = Object.keys(FILE_TYPES) as FileTypeKey[];
const DEFAULT_TYPES: FileTypeKey[] = ["pdf", "photo"];
const DOCUMENT_ACCEPT = ".pdf,.xlsx,.xls,.csv,.doc,.docx,.zip,image/*";

type DocumentKind = "boq" | "conditions" | "specifications" | "penaltyRules";
type ProjectDocument = {
  id: string;
  kind: DocumentKind;
  title: string;
  version: number;
  isCurrent: boolean;
  fileVersionId: string;
  filename: string;
  mediaType: string;
};
type PublicationCopy = {
  [Key in Exclude<keyof typeof dashboardMessages.en.tenderPublication, "alternativesAllowedPoints">]: string;
} & { alternativesAllowedPoints: readonly string[] };
type Props = {
  projectId: string;
  workFields: TenderWorkField[];
  /** Spec 359 part 4: the company's switched-on work categories; empty means the fixed list. */
  workSections?: { id: string; title: string }[];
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

type Draft = {
  workFieldId: string;
  alternativesAllowed: boolean;
  visibility: "public" | "invited";
  invited: string[];
  outside: OutsideInvitee[];
  inviteMessage: string;
  scopeKind: "full_project" | "sections";
  section: string;
  sectionOther: string;
  boq: string;
  penaltyRules: string;
  specifications: string[];
  conditions: string[];
  proposedTerms: string;
  bidBondRequired: boolean;
  bondTerms: string;
  fileTypes: Record<string, FileTypeKey[]>;
  expiry: Record<string, boolean>;
  initialDeadline: string;
  resubmissionRule: "not_allowed" | "after_fail_until_deadline";
  resubmissionDeadline: string;
  clarificationDeadline: string;
  bidDeadline: string;
  openingAt: string;
};

const EMPTY: Draft = {
  workFieldId: "",
  alternativesAllowed: false,
  visibility: "public",
  invited: [],
  outside: [],
  inviteMessage: "",
  scopeKind: "full_project",
  section: "",
  sectionOther: "",
  boq: "",
  penaltyRules: "",
  specifications: [],
  conditions: [],
  proposedTerms: "",
  bidBondRequired: false,
  bondTerms: "",
  fileTypes: {},
  expiry: {},
  initialDeadline: "",
  resubmissionRule: "not_allowed",
  resubmissionDeadline: "",
  clarificationDeadline: "",
  bidDeadline: "",
  openingAt: "",
};

const STEP_COUNT = 5;
/** Which step holds each place a blocker's "fix" link points at. */
const ANCHOR_STEP: Record<string, number> = {
  "work-field-id": 0,
  "tender-scope-kind": 0,
  "tender-documents": 1,
  "boq-version": 1,
  "penalty-rules-version": 1,
  "specification-versions": 1,
  "condition-versions": 1,
  "bid-bond-required": 2,
  "evidence-formats": 2,
  "evidence-expiry-requirements": 2,
  "initial-deadline": 3,
};
const DOCUMENT_FIELD: Record<string, string> = {
  boq: "#boq-version",
  conditions: "#condition-versions",
  specifications: "#specification-versions",
  penaltyRules: "#penalty-rules-version",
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

function toIso(value: string, timeZone: string): string | null {
  if (!value) return null;
  return projectDateTimeInputToIso(value, timeZone)?.replace(/\.\d{3}Z$/, "+00:00") ?? null;
}

function evidenceKinds(bidBondRequired: boolean): string[] {
  return bidBondRequired ? [...BASE_EVIDENCE_KINDS, "bidBond"] : [...BASE_EVIDENCE_KINDS];
}

function typesFor(draft: Draft, kind: string): FileTypeKey[] {
  return draft.fileTypes[kind] ?? DEFAULT_TYPES;
}

function sectionRef(
  draft: Draft,
  copy: (typeof tenderFormCopy)["en"] | (typeof tenderFormCopy)["ar"],
  workSections: { id: string; title: string }[] = [],
): string {
  if (draft.section === "other") return draft.sectionOther.trim();
  if (draft.section.startsWith("cat:"))
    return workSections.find((item) => `cat:${item.id}` === draft.section)?.title ?? "";
  return draft.section ? (copy.sections[draft.section as keyof typeof copy.sections] ?? "") : "";
}

function toBlocker(
  blocker: PublicationBlocker,
  projectId: string,
  locale: DashboardLocale,
  documents: ProjectDocument[],
): Blocker {
  const why = tenderBlockerCopy[locale].publish;
  const file = blocker.fileVersionId
    ? documents.find((item) => item.fileVersionId === blocker.fileVersionId)
    : undefined;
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

const selectClass = "border-input bg-background h-10 w-full rounded-lg border px-3 text-sm";

export function TenderPublicationForm({
  projectId,
  workFields,
  workSections = [],
  documents: initialDocuments,
  locale,
  timeZone,
  copy,
}: Props) {
  const router = useRouter();
  const words = tenderFormCopy[locale];
  const boqWords = boqSheetCopy[locale];
  const accessWords = tenderAccessCopy[locale];
  const [companies, setCompanies] = useState<ContractorCompany[] | null | "failed">(null);
  const draftKey = `tender:publication:${projectId}`;
  const storageKey = `ba:tender-draft:${projectId}`;
  const { markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const commandRef = useRef<{ fingerprint: string; id: string } | null>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [draftKept, setDraftKept] = useState(false);
  const [documents, setDocuments] = useState<ProjectDocument[]>(initialDocuments);
  const [step, setStep] = useState(0);
  const [stepError, setStepError] = useState<string[]>([]);
  const [showTypes, setShowTypes] = useState(false);
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState<FormStatus>({ kind: "idle" });
  const [pendingAnchor, setPendingAnchor] = useState<string | null>(null);

  // Bring back a draft kept on this device.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        setDraft({ ...EMPTY, ...(JSON.parse(raw) as Partial<Draft>) });
        setDraftKept(true);
      }
    } catch {
      /* a broken draft is ignored */
    }
  }, [storageKey]);

  // Spec 360: contractor companies for an invite-only tender, loaded when the owner picks it.
  useEffect(() => {
    if (draft.visibility !== "invited" || companies !== null) return;
    let live = true;
    void loadContractorCompanies().then((result) => {
      if (live) setCompanies(result);
    });
    return () => {
      live = false;
    };
  }, [draft.visibility, companies]);

  // The result (published, blocked or an error) shows under the long review: bring it into view.
  useEffect(() => {
    if (status.kind !== "idle") resultRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [status]);

  // After a step change for a blocker's fix link, scroll to and focus the field.
  useEffect(() => {
    if (!pendingAnchor) return;
    const target = document.getElementById(pendingAnchor);
    target?.scrollIntoView({ behavior: "smooth", block: "center" });
    if (target instanceof HTMLElement) target.focus({ preventScroll: true });
    setPendingAnchor(null);
  }, [pendingAnchor]);

  function update(patch: Partial<Draft>) {
    setDraft((current) => {
      const next = { ...current, ...patch };
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
        setDraftKept(true);
      } catch {
        /* storage full or blocked: the form still works */
      }
      return next;
    });
    setStepError([]);
    markDirty(draftKey);
  }

  function clearDraft() {
    window.localStorage.removeItem(storageKey);
    setDraft(EMPTY);
    setDraftKept(false);
    setStep(0);
    setStatus({ kind: "idle" });
    clearDirty(draftKey);
  }

  function goTo(next: number) {
    setStep(next);
    setStepError([]);
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /** What is still missing on a step, in plain words. */
  function problems(index: number): string[] {
    const out: string[] = [];
    if (index === 0) {
      if (!UUID.test(draft.workFieldId)) out.push(words.needWorkField);
      if (draft.scopeKind === "sections" && !sectionRef(draft, words, workSections)) out.push(words.needSection);
      const outside = readyInvitees(draft.outside);
      if (draft.visibility === "invited" && outside === null) out.push(accessWords.outsideBad);
      else if (draft.visibility === "invited" && draft.invited.length === 0 && (outside ?? []).length === 0)
        out.push(accessWords.needCompany);
    }
    if (index === 1) {
      if (!UUID.test(draft.boq)) out.push(words.needBoq);
      if (draft.specifications.length === 0) out.push(words.needSpecs);
      if (draft.conditions.length === 0) out.push(words.needConditions);
    }
    if (index === 2) {
      if (!draft.proposedTerms.trim()) out.push(words.needTerms);
      if (draft.bidBondRequired && !draft.bondTerms.trim()) out.push(words.needBond);
      if (evidenceKinds(draft.bidBondRequired).some((kind) => typesFor(draft, kind).length === 0))
        out.push(words.needOneType);
    }
    if (index === 3) {
      const initial = toIso(draft.initialDeadline, timeZone);
      const bid = toIso(draft.bidDeadline, timeZone);
      const opening = toIso(draft.openingAt, timeZone);
      const resubmission =
        draft.resubmissionRule === "after_fail_until_deadline" ? toIso(draft.resubmissionDeadline, timeZone) : initial;
      const clarification = draft.clarificationDeadline ? toIso(draft.clarificationDeadline, timeZone) : null;
      if (!initial || !bid || !opening || !resubmission || (draft.clarificationDeadline && !clarification)) {
        out.push(words.needDates);
      } else {
        const t = (value: string) => new Date(value).getTime();
        const now = Date.now();
        const ordered =
          t(initial) > now &&
          (draft.resubmissionRule === "not_allowed" || t(resubmission) > t(initial)) &&
          t(bid) > t(resubmission) &&
          t(opening) > t(bid) &&
          (clarification === null || (t(clarification) > now && t(bid) > t(clarification)));
        if (!ordered) out.push(words.datesOrder);
      }
    }
    return out;
  }

  function next() {
    const missing = problems(step);
    if (missing.length > 0) {
      setStepError(missing);
      return;
    }
    goTo(Math.min(step + 1, STEP_COUNT - 1));
  }

  // A blocker's "fix" link (#field) opens the step that holds the field. Enter on a link also fires "click".
  useEffect(() => {
    const form = formRef.current;
    if (!form) return;
    const onClick = (event: MouseEvent) => {
      const link = (event.target as HTMLElement | null)?.closest<HTMLAnchorElement>('a[href^="#"]');
      if (!link) return;
      const id = link.getAttribute("href")?.slice(1) ?? "";
      const target = ANCHOR_STEP[id];
      if (target === undefined) return;
      event.preventDefault();
      setStep(target);
      setPendingAnchor(id);
    };
    form.addEventListener("click", onClick);
    return () => form.removeEventListener("click", onClick);
  }, []);

  async function refreshDocuments(): Promise<ProjectDocument[] | null> {
    try {
      const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/documents`, {
        credentials: "same-origin",
        cache: "no-store",
      });
      const result = await response.json();
      if (result?.status === "ready" && Array.isArray(result.documents)) {
        setDocuments(result.documents);
        return result.documents as ProjectDocument[];
      }
    } catch {
      /* the caller says the upload could not be confirmed */
    }
    return null;
  }

  // The BOQ sheets page opens in a new tab: when the person comes back, list any BOQ file saved there.
  useEffect(() => {
    const onFocus = () => void refreshDocuments();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  });

  /** Upload one file into Project Documents and return its new file-version id. */
  async function uploadOne(
    kind: DocumentKind,
    file: File,
  ): Promise<{ ok: true; fileVersionId: string } | { ok: false; denied: boolean }> {
    const csrf = csrfToken();
    if (!csrf) return { ok: false, denied: false };
    const title = file.name.replace(/\.[^.]+$/, "").slice(0, 255) || file.name.slice(0, 255);
    const previous = documents.find((item) => item.kind === kind && item.title === title && item.isCurrent);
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
      const list = await refreshDocuments();
      const created = list?.find((item) => item.id === documentId && item.isCurrent);
      return created ? { ok: true, fileVersionId: created.fileVersionId } : { ok: false, denied: false };
    } catch {
      return { ok: false, denied: false };
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step !== STEP_COUNT - 1) {
      next();
      return;
    }
    for (let index = 0; index < STEP_COUNT - 1; index += 1) {
      const missing = problems(index);
      if (missing.length > 0) {
        setStep(index);
        setStepError(missing);
        return;
      }
    }
    const csrf = csrfToken();
    if (!csrf) {
      setStatus({ kind: "message", text: copy.sessionRestore });
      return;
    }
    const kinds = evidenceKinds(draft.bidBondRequired);
    const initialDeadline = toIso(draft.initialDeadline, timeZone);
    const resubmissionDeadline =
      draft.resubmissionRule === "after_fail_until_deadline"
        ? toIso(draft.resubmissionDeadline, timeZone)
        : // Not allowed: the API still wants a later time; one minute after qualification closes is never used.
          initialDeadline
          ? new Date(new Date(initialDeadline).getTime() + 60_000).toISOString().replace(/\.\d{3}Z$/, "+00:00")
          : null;
    const section = sectionRef(draft, words, workSections);
    const payload = {
      workFieldId: draft.workFieldId,
      scope: { kind: draft.scopeKind, sectionRefs: draft.scopeKind === "sections" ? [section] : [] },
      boqFileVersionId: draft.boq,
      penaltyRulesFileVersionId: UUID.test(draft.penaltyRules) ? draft.penaltyRules : null,
      specificationFileVersionIds: draft.specifications,
      conditionFileVersionIds: draft.conditions,
      proposedPenaltyText: draft.proposedTerms.trim(),
      bidBondRequired: draft.bidBondRequired,
      alternativesAllowed: draft.alternativesAllowed,
      bidBondRequirementText: draft.bidBondRequired ? draft.bondTerms.trim() : null,
      requiredEvidenceFormats: Object.fromEntries(
        kinds.map((kind) => [kind, typesFor(draft, kind).flatMap((type) => [...FILE_TYPES[type]])]),
      ),
      requiredEvidenceExpiry: Object.fromEntries(kinds.map((kind) => [kind, draft.expiry[kind] === true])),
      prequalification: {
        initialDeadline,
        resubmissionDeadline,
        resubmissionRule: draft.resubmissionRule,
        clarificationDeadline: draft.clarificationDeadline ? toIso(draft.clarificationDeadline, timeZone) : null,
      },
      bidDeadline: toIso(draft.bidDeadline, timeZone),
      openingAt: toIso(draft.openingAt, timeZone),
    };
    const invitedOnly = draft.visibility === "invited";
    const message = draft.inviteMessage.trim();
    const access = {
      visibility: draft.visibility,
      companyIds: invitedOnly ? draft.invited : [],
      invitees: invitedOnly ? (readyInvitees(draft.outside) ?? []) : [],
      message: invitedOnly && message !== "" ? message : null,
    };
    const fingerprint = JSON.stringify([payload, access]);
    if (commandRef.current?.fingerprint !== fingerprint) commandRef.current = { fingerprint, id: crypto.randomUUID() };
    setPending(true);
    setStatus({ kind: "idle" });
    try {
      // Spec 360: who may see the tender is saved under the same key first; publishing applies it.
      const intent = await fetch(`/api/projects/${encodeURIComponent(projectId)}/tender-access-intents`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, "Idempotency-Key": commandRef.current.id },
        body: JSON.stringify(access),
      });
      // 409: this key was already used by a publish (a retry); the publish answer below tells what happened.
      // 404 from an older server without this step: a public tender may still be published, never an invite-only one.
      const intentOk = intent.ok || intent.status === 409 || (intent.status === 404 && draft.visibility === "public");
      if (!intentOk) {
        const answer = await intent.json().catch(() => null);
        setStatus({
          kind: "message",
          text: answer?.code === "EMAIL_IN_USE" ? accessWords.emailInUse : accessWords.saveFailed,
        });
        return;
      }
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
        window.localStorage.removeItem(storageKey);
        setDraftKept(false);
        setStatus({ kind: "published", packageNumber: result.packageNumber, tenderId: result.tenderId });
        router.refresh();
      } else if (result?.status === "blocked" && Array.isArray(result.blockers)) {
        setStatus({ kind: "blocked", blockers: result.blockers });
      } else if (result?.status === "denied") {
        setStatus({ kind: "message", text: copy.denied });
      } else if (result?.status === "unauthenticated") {
        setStatus({ kind: "message", text: copy.sessionExpired });
      } else if (result?.status === "conflict") {
        commandRef.current = null;
        setStatus({ kind: "message", text: copy.conflict });
      } else {
        setStatus({ kind: "message", text: copy.publishFailed });
      }
    } catch {
      setStatus({ kind: "message", text: copy.network });
    } finally {
      setPending(false);
    }
  }

  const evidenceLabels = dashboardMessages[locale].opportunities.evidenceLabels as Record<string, string>;
  const workField = workFields.find((field) => field.id === draft.workFieldId);
  const docName = (id: string) => {
    const item = documents.find((doc) => doc.fileVersionId === id);
    return item ? `${item.title} · ${interpolate(words.version, { n: item.version })}` : id;
  };
  const typesText = (kind: string) =>
    typesFor(draft, kind)
      .map((type) => words.typeNames[type])
      .join(locale === "ar" ? "، " : ", ");

  return (
    <form
      className="space-y-6"
      dir={locale === "ar" ? "rtl" : "ltr"}
      lang={locale}
      data-no-draft
      noValidate
      ref={formRef}
      onSubmit={submit}
    >
      <div ref={topRef} className="scroll-mt-24" />
      <Stepper steps={words.steps} current={step} onPick={(index) => index < step && goTo(index)} />
      <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-2 text-sm">
        <span>{interpolate(words.stepOf, { n: step + 1, total: STEP_COUNT })}</span>
        {draftKept && status.kind !== "published" ? (
          <span className="flex items-center gap-2">
            <span role="status">{words.draftSaved}</span>
            <Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={clearDraft}>
              {words.clearDraft}
            </Button>
          </span>
        ) : null}
      </div>

      <fieldset disabled={pending || status.kind === "published"} className="contents">
        <p className="text-muted-foreground text-xs">
          <RequiredMark className="ms-0 me-1" />
          {words.requiredNote}
        </p>

        {step === 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>{copy.scopeTitle}</CardTitle>
              <CardDescription>{words.scopeHelp}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5">
              <ProjectTimeZoneNote locale={locale} timeZone={timeZone} className="text-muted-foreground text-sm" />
              <Field id="work-field-id" required label={copy.workField}>
                <select
                  id="work-field-id"
                  className={selectClass}
                  value={draft.workFieldId}
                  onChange={(event) => update({ workFieldId: event.target.value })}
                >
                  <option value="">{copy.chooseWorkField}</option>
                  {workFields.map((field) => (
                    <option key={field.id} value={field.id}>
                      {field.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field id="tender-scope-kind" label={copy.scope}>
                <div id="tender-scope-kind" className="grid gap-2 sm:grid-cols-2" role="radiogroup" tabIndex={-1}>
                  {(["full_project", "sections"] as const).map((kind) => (
                    <ChoiceCard
                      key={kind}
                      type="radio"
                      name="tender-scope-kind"
                      checked={draft.scopeKind === kind}
                      onChange={() => update({ scopeKind: kind })}
                      title={kind === "full_project" ? copy.fullProject : copy.oneSection}
                    />
                  ))}
                </div>
              </Field>
              {draft.scopeKind === "sections" ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field id="section-refs" required label={words.section}>
                    <select
                      id="section-refs"
                      className={selectClass}
                      value={draft.section}
                      onChange={(event) => update({ section: event.target.value })}
                    >
                      <option value="">{words.chooseSection}</option>
                      {workSections.map((section) => (
                        <option key={section.id} value={`cat:${section.id}`}>
                          {section.title}
                        </option>
                      ))}
                      {/* The fixed list when there is no library, and an older kept draft's choice. */}
                      {SECTION_KEYS.filter((key) => workSections.length === 0 || draft.section === key).map((key) => (
                        <option key={key} value={key}>
                          {words.sections[key]}
                        </option>
                      ))}
                      <option value="other">{words.sectionOther}</option>
                    </select>
                  </Field>
                  {draft.section === "other" ? (
                    <Field id="section-other" required label={words.sectionOtherLabel}>
                      <Input
                        id="section-other"
                        maxLength={128}
                        autoComplete="off"
                        placeholder={words.sectionOtherPlaceholder}
                        value={draft.sectionOther}
                        onChange={(event) => update({ sectionOther: event.target.value })}
                      />
                    </Field>
                  ) : null}
                  <p className="text-muted-foreground text-sm sm:col-span-2">{copy.sectionHelp}</p>
                </div>
              ) : null}
              <ChoiceCard
                type="checkbox"
                checked={draft.alternativesAllowed}
                onChange={(checked) => update({ alternativesAllowed: checked })}
                title={copy.alternativesAllowed}
                help={copy.alternativesAllowedHelp}
              />
              <ul className="grid list-disc gap-1.5 ps-5 text-muted-foreground text-sm">
                {copy.alternativesAllowedPoints.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
              <fieldset id="tender-visibility" className="grid gap-3">
                <legend className="mb-2 font-medium">{accessWords.title}</legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  <ChoiceCard
                    type="radio"
                    name="tender-visibility"
                    checked={draft.visibility === "public"}
                    onChange={() => update({ visibility: "public" })}
                    title={accessWords.publicTitle}
                    help={accessWords.publicHelp}
                  />
                  <ChoiceCard
                    type="radio"
                    name="tender-visibility"
                    checked={draft.visibility === "invited"}
                    onChange={() => update({ visibility: "invited" })}
                    title={accessWords.invitedTitle}
                    help={accessWords.invitedHelp}
                  />
                </div>
                {draft.visibility === "invited" ? (
                  <>
                    <p className="text-muted-foreground text-sm">{accessWords.pickHelp}</p>
                    <CompanyPicker
                      companies={companies}
                      picked={draft.invited}
                      onChange={(ids) => update({ invited: ids })}
                      words={accessWords}
                    />
                    <OutsideInviteeRows
                      rows={draft.outside}
                      message={draft.inviteMessage}
                      onChange={(rows, message) => update({ outside: rows, inviteMessage: message })}
                      words={accessWords}
                      idPrefix="tender-invite"
                    />
                  </>
                ) : null}
              </fieldset>
            </CardContent>
          </Card>
        ) : null}

        {step === 1 ? (
          <Card id="tender-documents">
            <CardHeader>
              <CardTitle>{copy.documentsTitle}</CardTitle>
              <CardDescription>{words.documentsHelp}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-6">
              {/* Spec 358: the form only chooses or uploads the BOQ file; sheets are built on the BOQ sheets page. */}
              <div id="boq-version" tabIndex={-1} className="grid gap-3">
                <DocumentSlot
                  id="boq-version-upload"
                  kind="boq"
                  required
                  label={copy.boq}
                  help={words.boqHelp}
                  multiple={false}
                  documents={documents}
                  selected={draft.boq ? [draft.boq] : []}
                  onSelect={(ids) => update({ boq: ids[0] ?? "" })}
                  upload={uploadOne}
                  words={words}
                />
                <BoqSheetChoice
                  projectId={projectId}
                  locale={locale}
                  selectedFileVersionId={draft.boq}
                  currentFileVersionIds={documents
                    .filter((item) => item.kind === "boq" && item.isCurrent)
                    .map((item) => item.fileVersionId)}
                  upload={(file) => uploadOne("boq", file)}
                  onChoose={(fileVersionId) => update({ boq: fileVersionId })}
                />
                <div className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed p-4 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{boqWords.formBuildTitle}</p>
                    <p className="text-muted-foreground">{boqWords.formBuildHelp}</p>
                  </div>
                  <Button asChild variant="outline" size="sm">
                    <Link
                      href={`/dashboard/projects/${encodeURIComponent(projectId)}/tenders/boq-sheets`}
                      target="_blank"
                      rel="noopener"
                    >
                      {boqWords.formBuildLink}
                    </Link>
                  </Button>
                </div>
              </div>
              <DocumentSlot
                id="specification-versions"
                kind="specifications"
                required
                label={copy.specifications}
                help={words.specificationsHelp}
                multiple
                documents={documents}
                selected={draft.specifications}
                onSelect={(ids) => update({ specifications: ids })}
                upload={uploadOne}
                words={words}
              />
              <DocumentSlot
                id="condition-versions"
                kind="conditions"
                required
                label={copy.conditions}
                help={words.conditionsHelp}
                multiple
                documents={documents}
                selected={draft.conditions}
                onSelect={(ids) => update({ conditions: ids })}
                upload={uploadOne}
                words={words}
              />
              <DocumentSlot
                id="penalty-rules-version"
                kind="penaltyRules"
                label={copy.penaltyRules}
                help={words.penaltyHelp}
                multiple={false}
                optionalLabel={words.noPenalty}
                documents={documents}
                selected={draft.penaltyRules ? [draft.penaltyRules] : []}
                onSelect={(ids) => update({ penaltyRules: ids[0] ?? "" })}
                upload={uploadOne}
                words={words}
              />
            </CardContent>
          </Card>
        ) : null}

        {step === 2 ? (
          <Card>
            <CardHeader>
              <CardTitle>{words.steps[2]}</CardTitle>
              <CardDescription>{words.prequalHelp}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5">
              <Field id="proposed-terms" required label={copy.proposedTerms}>
                <Textarea
                  id="proposed-terms"
                  maxLength={10000}
                  rows={4}
                  placeholder={copy.proposedTermsPlaceholder}
                  value={draft.proposedTerms}
                  onChange={(event) => update({ proposedTerms: event.target.value })}
                />
              </Field>
              <ChoiceCard
                id="bid-bond-required"
                type="checkbox"
                checked={draft.bidBondRequired}
                onChange={(checked) => update({ bidBondRequired: checked })}
                title={copy.requireBond}
              />
              {draft.bidBondRequired ? (
                <Field id="bid-bond-terms" required label={copy.bondTerms}>
                  <Textarea
                    id="bid-bond-terms"
                    maxLength={10000}
                    rows={3}
                    value={draft.bondTerms}
                    onChange={(event) => update({ bondTerms: event.target.value })}
                  />
                </Field>
              ) : null}

              <div id="evidence-formats" tabIndex={-1} className="grid gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-medium">{words.evidenceTitle}</h3>
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    className="h-auto p-0"
                    onClick={() => setShowTypes((v) => !v)}
                  >
                    {showTypes ? words.hideTypes : words.changeTypes}
                  </Button>
                </div>
                <ul id="evidence-expiry-requirements" tabIndex={-1} className="divide-y rounded-lg border">
                  {evidenceKinds(draft.bidBondRequired).map((kind) => (
                    <li key={kind} className="grid gap-2 p-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium">{evidenceLabels[kind] ?? kind}</span>
                        <label className="text-muted-foreground flex items-center gap-2">
                          <input
                            type="checkbox"
                            className="accent-primary size-4"
                            checked={draft.expiry[kind] === true}
                            onChange={(event) => update({ expiry: { ...draft.expiry, [kind]: event.target.checked } })}
                          />
                          {words.expiryColumn}
                        </label>
                      </div>
                      {showTypes ? (
                        <div className="flex flex-wrap gap-2">
                          {FILE_TYPE_KEYS.map((type) => {
                            const on = typesFor(draft, kind).includes(type);
                            return (
                              <label key={type} className="flex items-center gap-2 rounded-md border px-2 py-1">
                                <input
                                  type="checkbox"
                                  className="accent-primary size-4"
                                  checked={on}
                                  onChange={(event) => {
                                    const current = typesFor(draft, kind);
                                    const nextTypes = event.target.checked
                                      ? FILE_TYPE_KEYS.filter((key) => key === type || current.includes(key))
                                      : current.filter((key) => key !== type);
                                    update({ fileTypes: { ...draft.fileTypes, [kind]: nextTypes } });
                                  }}
                                />
                                {words.typeNames[type]}
                              </label>
                            );
                          })}
                        </div>
                      ) : (
                        <span className="text-muted-foreground">
                          {interpolate(words.acceptedTypes, { types: typesText(kind) })}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
                <p className="text-muted-foreground text-sm">{copy.evidenceExpiryRequirementsHelp}</p>
              </div>
            </CardContent>
          </Card>
        ) : null}

        {step === 3 ? (
          <Card>
            <CardHeader>
              <CardTitle>{copy.deadlinesTitle}</CardTitle>
              <CardDescription>{words.datesHelp}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <ProjectTimeZoneNote
                locale={locale}
                timeZone={timeZone}
                className="text-muted-foreground text-sm sm:col-span-2"
              />
              <Field id="initial-deadline" required label={copy.initialDeadline}>
                <Input
                  id="initial-deadline"
                  type="datetime-local"
                  value={draft.initialDeadline}
                  onChange={(event) => update({ initialDeadline: event.target.value })}
                />
              </Field>
              <Field id="clarification-deadline" label={copy.clarificationDeadline}>
                <Input
                  id="clarification-deadline"
                  type="datetime-local"
                  value={draft.clarificationDeadline}
                  onChange={(event) => update({ clarificationDeadline: event.target.value })}
                />
              </Field>
              <Field id="resubmission-rule" label={copy.resubmissionRule}>
                <select
                  id="resubmission-rule"
                  className={selectClass}
                  value={draft.resubmissionRule}
                  onChange={(event) => update({ resubmissionRule: event.target.value as Draft["resubmissionRule"] })}
                >
                  <option value="not_allowed">{copy.resubmissionNotAllowed}</option>
                  <option value="after_fail_until_deadline">{copy.resubmissionAfterFail}</option>
                </select>
              </Field>
              {draft.resubmissionRule === "after_fail_until_deadline" ? (
                <Field id="resubmission-deadline" required label={copy.resubmissionDeadline}>
                  <Input
                    id="resubmission-deadline"
                    type="datetime-local"
                    value={draft.resubmissionDeadline}
                    onChange={(event) => update({ resubmissionDeadline: event.target.value })}
                  />
                </Field>
              ) : (
                <p className="text-muted-foreground self-end pb-2 text-sm">{words.resubmissionHidden}</p>
              )}
              <Field id="bid-deadline" required label={copy.bidDeadline}>
                <Input
                  id="bid-deadline"
                  type="datetime-local"
                  value={draft.bidDeadline}
                  onChange={(event) => update({ bidDeadline: event.target.value })}
                />
              </Field>
              <Field id="opening-at" required label={copy.openingAt}>
                <Input
                  id="opening-at"
                  type="datetime-local"
                  value={draft.openingAt}
                  onChange={(event) => update({ openingAt: event.target.value })}
                />
              </Field>
            </CardContent>
          </Card>
        ) : null}

        {step === 4 ? (
          <Card>
            <CardHeader>
              <CardTitle>{words.steps[4]}</CardTitle>
              <CardDescription>{words.reviewHelp}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4">
              <ReviewGroup title={words.steps[0]} onEdit={() => goTo(0)} editLabel={words.edit}>
                <ReviewRow label={copy.workField} value={workField?.label ?? "—"} />
                <ReviewRow
                  label={copy.scope}
                  value={draft.scopeKind === "sections" ? sectionRef(draft, words, workSections) : words.wholeProject}
                />
                <ReviewRow label={copy.alternativesAllowed} value={draft.alternativesAllowed ? words.yes : words.no} />
                <ReviewRow
                  label={accessWords.reviewLabel}
                  value={
                    draft.visibility === "invited"
                      ? interpolate(accessWords.reviewInvited, {
                          names:
                            draft.invited
                              .map(
                                (id) =>
                                  (Array.isArray(companies)
                                    ? companies.find((c) => c.companyId === id)?.label
                                    : null) ?? id,
                              )
                              .join(locale === "ar" ? "، " : ", ") || "—",
                        })
                      : accessWords.publicTitle
                  }
                />
                {draft.visibility === "invited" && (readyInvitees(draft.outside) ?? []).length > 0 ? (
                  <ReviewRow
                    label={accessWords.outsideEmail}
                    value={interpolate(accessWords.reviewOutside, {
                      emails: (readyInvitees(draft.outside) ?? [])
                        .map((row) => `${row.companyName} <${row.email}>`)
                        .join(locale === "ar" ? "، " : ", "),
                    })}
                  />
                ) : null}
              </ReviewGroup>
              <ReviewGroup title={words.steps[1]} onEdit={() => goTo(1)} editLabel={words.edit}>
                <ReviewRow label={copy.boq} value={draft.boq ? docName(draft.boq) : "—"} />
                <ReviewRow label={copy.specifications} value={draft.specifications.map(docName).join(" · ") || "—"} />
                <ReviewRow label={copy.conditions} value={draft.conditions.map(docName).join(" · ") || "—"} />
                <ReviewRow
                  label={copy.penaltyRules}
                  value={draft.penaltyRules ? docName(draft.penaltyRules) : words.none}
                />
              </ReviewGroup>
              <ReviewGroup title={words.steps[2]} onEdit={() => goTo(2)} editLabel={words.edit}>
                <ReviewRow label={copy.proposedTerms} value={draft.proposedTerms || "—"} />
                <ReviewRow label={copy.requireBond} value={draft.bidBondRequired ? words.yes : words.no} />
                {evidenceKinds(draft.bidBondRequired).map((kind) => (
                  <ReviewRow
                    key={kind}
                    label={evidenceLabels[kind] ?? kind}
                    value={`${typesText(kind)}${draft.expiry[kind] ? ` · ${words.expiryColumn}` : ""}`}
                  />
                ))}
              </ReviewGroup>
              <ReviewGroup title={words.steps[3]} onEdit={() => goTo(3)} editLabel={words.edit}>
                <ReviewRow label={copy.initialDeadline} value={draft.initialDeadline.replace("T", " ") || "—"} />
                {draft.clarificationDeadline ? (
                  <ReviewRow label={copy.clarificationDeadline} value={draft.clarificationDeadline.replace("T", " ")} />
                ) : null}
                <ReviewRow
                  label={copy.resubmissionRule}
                  value={
                    draft.resubmissionRule === "not_allowed"
                      ? copy.resubmissionNotAllowed
                      : `${copy.resubmissionAfterFail} · ${draft.resubmissionDeadline.replace("T", " ")}`
                  }
                />
                <ReviewRow label={copy.bidDeadline} value={draft.bidDeadline.replace("T", " ") || "—"} />
                <ReviewRow label={copy.openingAt} value={draft.openingAt.replace("T", " ") || "—"} />
              </ReviewGroup>
            </CardContent>
          </Card>
        ) : null}
      </fieldset>

      {stepError.length > 0 ? (
        <div
          role="alert"
          className="border-destructive/40 bg-destructive/5 text-destructive rounded-lg border p-3 text-sm"
        >
          <p className="font-medium">{words.stepIncomplete}</p>
          <ul className="mt-1 list-disc ps-5">
            {stepError.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <div ref={resultRef} />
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

      {status.kind !== "published" ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button type="button" variant="outline" disabled={step === 0 || pending} onClick={() => goTo(step - 1)}>
            {words.back}
          </Button>
          {/* Separate keys: without them React reuses the Next button as the Publish button mid-click, and the
              click on Next at the Dates step then submits the form and publishes before the review is seen. */}
          {step < STEP_COUNT - 1 ? (
            <Button key="next" type="button" onClick={next}>
              {words.next}
            </Button>
          ) : (
            <Button key="publish" type="submit" disabled={pending}>
              {pending ? copy.publishing : copy.publish}
            </Button>
          )}
        </div>
      ) : null}
    </form>
  );
}

function Stepper({
  steps,
  current,
  onPick,
}: {
  steps: readonly string[];
  current: number;
  onPick: (index: number) => void;
}) {
  return (
    <ol className="grid grid-cols-5 gap-2">
      {steps.map((label, index) => {
        const done = index < current;
        const active = index === current;
        return (
          <li key={label}>
            <button
              type="button"
              disabled={!done}
              onClick={() => onPick(index)}
              aria-current={active ? "step" : undefined}
              className="group grid w-full gap-2 text-start disabled:cursor-default"
            >
              <span className={`h-1.5 rounded-full ${active || done ? "bg-primary" : "bg-muted"}`} aria-hidden />
              <span
                className={`truncate text-xs sm:text-sm ${active ? "font-semibold" : done ? "text-foreground group-hover:underline" : "text-muted-foreground"}`}
              >
                {index + 1}. {label}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function ChoiceCard({
  id,
  type,
  name,
  checked,
  onChange,
  title,
  help,
}: {
  id?: string;
  type: "radio" | "checkbox";
  name?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  title: string;
  help?: string;
}) {
  return (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm ${checked ? "border-primary bg-primary/5" : ""}`}
    >
      <input
        id={id}
        type={type}
        name={name}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="accent-primary mt-0.5 size-4"
      />
      <span className="grid gap-1">
        <span className="font-medium">{title}</span>
        {help ? <span className="text-muted-foreground">{help}</span> : null}
      </span>
    </label>
  );
}

function DocumentSlot({
  id,
  kind,
  label,
  help,
  multiple,
  optionalLabel,
  required = false,
  documents,
  selected,
  onSelect,
  upload,
  words,
}: {
  id: string;
  kind: DocumentKind;
  label: string;
  help: string;
  multiple: boolean;
  optionalLabel?: string;
  required?: boolean;
  documents: ProjectDocument[];
  selected: string[];
  onSelect: (ids: string[]) => void;
  upload: (
    kind: DocumentKind,
    file: File,
  ) => Promise<{ ok: true; fileVersionId: string } | { ok: false; denied: boolean }>;
  words: (typeof tenderFormCopy)["en"] | (typeof tenderFormCopy)["ar"];
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState<{ text: string; bad: boolean }[]>([]);
  const current = documents.filter((item) => item.kind === kind && item.isCurrent);

  function toggle(fileVersionId: string, on: boolean) {
    if (multiple)
      onSelect(
        on
          ? [...selected.filter((item) => item !== fileVersionId), fileVersionId]
          : selected.filter((item) => item !== fileVersionId),
      );
    else onSelect(on ? [fileVersionId] : []);
  }

  async function onFiles(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    if (files.length === 0) return;
    setBusy(true);
    const nextNotes: { text: string; bad: boolean }[] = [];
    let chosen = multiple ? [...selected] : selected;
    for (const file of multiple ? files : files.slice(0, 1)) {
      setNotes([...nextNotes, { text: interpolate(words.uploading, { name: file.name }), bad: false }]);
      const result = await upload(kind, file);
      if (result.ok) {
        chosen = multiple
          ? [...chosen.filter((item) => item !== result.fileVersionId), result.fileVersionId]
          : [result.fileVersionId];
        nextNotes.push({ text: interpolate(words.uploaded, { name: file.name }), bad: false });
      } else {
        nextNotes.push({
          text: result.denied ? words.uploadDenied : interpolate(words.uploadFailed, { name: file.name }),
          bad: true,
        });
      }
    }
    onSelect(chosen);
    setNotes(nextNotes);
    setBusy(false);
    if (inputRef.current) inputRef.current.value = "";
  }

  return (
    <section id={id} tabIndex={-1} className="grid gap-3 rounded-lg border p-4">
      <div>
        <h3 className="text-sm font-semibold">
          {label}
          {required ? <RequiredMark /> : null}
        </h3>
        <p className="text-muted-foreground text-sm">{help}</p>
      </div>
      {current.length > 0 || optionalLabel ? (
        <div className="grid gap-2">
          {current.length > 0 ? <p className="text-muted-foreground text-xs">{words.alreadyUploaded}</p> : null}
          {optionalLabel ? (
            <label
              className={`flex items-center gap-3 rounded-md border px-3 py-2 text-sm ${selected.length === 0 ? "border-primary bg-primary/5" : ""}`}
            >
              <input
                type="radio"
                name={`${id}-choice`}
                className="accent-primary size-4"
                checked={selected.length === 0}
                onChange={() => onSelect([])}
              />
              {optionalLabel}
            </label>
          ) : null}
          {current.map((item) => {
            const on = selected.includes(item.fileVersionId);
            return (
              <label
                key={item.fileVersionId}
                className={`flex items-center gap-3 rounded-md border px-3 py-2 text-sm ${on ? "border-primary bg-primary/5" : ""}`}
              >
                <input
                  type={multiple ? "checkbox" : "radio"}
                  name={`${id}-choice`}
                  className="accent-primary size-4"
                  checked={on}
                  onChange={(event) => toggle(item.fileVersionId, event.target.checked)}
                />
                <span className="min-w-0 flex-1">
                  <bdi className="block truncate font-medium">{item.title}</bdi>
                  <span className="text-muted-foreground block truncate text-xs" dir="ltr">
                    {item.filename} · {interpolate(words.version, { n: item.version })}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      ) : null}
      <div className="grid gap-2">
        <p className="text-muted-foreground text-xs">{words.uploadNew}</p>
        <FileDropInput
          ref={inputRef}
          accept={DOCUMENT_ACCEPT}
          multiple={multiple}
          disabled={busy}
          onChange={onFiles}
          aria-label={`${words.uploadNew}: ${label}`}
        />
        {notes.map((note) => (
          <p
            key={note.text}
            role="status"
            className={`text-sm ${note.bad ? "text-destructive" : "text-muted-foreground"}`}
          >
            {note.text}
          </p>
        ))}
      </div>
    </section>
  );
}

function ReviewGroup({
  title,
  onEdit,
  editLabel,
  children,
}: {
  title: string;
  onEdit: () => void;
  editLabel: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-lg border">
      <div className="flex items-center justify-between border-b px-4 py-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        <Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={onEdit}>
          {editLabel}
        </Button>
      </div>
      <dl className="divide-y">{children}</dl>
    </section>
  );
}

function ReviewRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-1 px-4 py-2 text-sm sm:grid-cols-[minmax(0,14rem)_1fr] sm:gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="whitespace-pre-wrap break-words">
        <bdi>{value}</bdi>
      </dd>
    </div>
  );
}

function Field({
  id,
  label,
  required = false,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-2 text-sm font-medium">
      <label htmlFor={id}>
        {label}
        {required ? <RequiredMark /> : null}
      </label>
      {children}
    </div>
  );
}
