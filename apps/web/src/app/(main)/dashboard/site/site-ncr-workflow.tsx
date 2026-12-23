"use client";

import type { FormEvent } from "react";
import { useCallback, useEffect, useRef, useState } from "react";

import { useSearchParams } from "next/navigation";

import { type Blocker, BlockerHelp } from "@/components/blocker-help";
import { FileDropInput } from "@/components/file-drop-input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { markAgentFormSent, useAgentFill } from "@/lib/agent-fill";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import { type DashboardLocale, dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import { executionBlockerCopy } from "@/lib/i18n/execution-blocker-copy";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import { projectDateTimeInputToIso } from "@/lib/i18n/project-date-time.mjs";
import { ProjectTimeZoneNote } from "@/lib/i18n/project-time-zone-note";
import { keepSiteList, queueOutboxItem, readSiteList } from "@/lib/offline/client";

import { apiDateTime } from "./api-date-time.mjs";
import { AssistantReviewCard } from "./assistant-review-card";
import { fillHandoff, handoffPictureFile, markupHandoffCopy, takeMarkupHandoff } from "./drawing-markup/markup-handoff";
import { PinPicturePreview } from "./drawing-markup/pin-picture-preview";
import { issueAssistantCopy } from "./site-assistant-copy";
import { SiteEvidencePreview } from "./site-evidence-preview";
import { type SiteAssistantNotes, SiteInspectionAssistant } from "./site-inspection-assistant";
import { isOfflineError } from "./site-inspection-offline.mjs";
import { ncrRaiseOutboxItem, ncrResponseOutboxItem } from "./site-offline-items.mjs";
import { siteOutboxCopy } from "./site-outbox-copy";
import { SavedOnSiteLine, useSavedOnSite } from "./site-saved-on-site";

type Ncr = {
  ref: { recordId: string; businessVersion: number };
  contractId: string;
  discipline: string;
  location: string;
  description: string;
  correctiveAction: string;
  severity: string;
  state: "open" | "closed";
  origin: "manual";
  responsibleCompanyId: string;
  issuedByAccountId: string;
  issuedAt: string;
  ageHours: number;
  originalDeadlineAt: string;
  deadlineAt: string;
  canChangeDeadline: boolean;
  deadlineRevisions: Array<{
    ref: { recordId: string; businessVersion: number };
    previousDeadlineAt: string;
    revisedDeadlineAt: string;
    reason: string;
    authorityRole: string;
    decidedByAccountId: string;
    decidedAt: string;
  }>;
  evidenceCount: number;
  evidence: Array<{ kind: "ncr" | "response" | "decision"; fileVersionId: string }>;
  latestResponseRef: { recordId: string; businessVersion: number } | null;
};
type ListResult = { status: string; items?: Ncr[]; nextCursor?: string | null };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const disciplines = ["Architectural", "Structural", "Mechanical", "Electrical", "Plumbing"] as const;
type Discipline = (typeof disciplines)[number];
/** Spec 351: what the NCR assistant fills in. The discipline is always one the engineer may raise NCRs for. */
type NcrDraft = {
  discipline: string | null;
  severity: string | null;
  location: string | null;
  description: string | null;
  correctiveAction: string | null;
  deadline: string | null;
};
const csrf = () =>
  typeof document === "undefined" ? "" : (document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1] ?? "");
const isoNow = () => apiDateTime(Date.now()) ?? "";
/** A 403 that is the role saying no, not a stale page (the session check answers `invalid`); only then is anyone told. */
async function refusedForRole(response: Response): Promise<boolean> {
  if (response.status !== 403) return false;
  const body = (await response
    .clone()
    .json()
    .catch(() => null)) as { status?: string } | null;
  return body?.status !== "invalid";
}
const failureMessage = (status: number, forbidden: string, conflict: string, fallback: string) => {
  if (status === 403) return forbidden;
  if (status === 409) return conflict;
  return fallback;
};
async function upload(
  contractId: string,
  ncrId: string,
  kind: "ncr" | "response" | "decision",
  recordId: string,
  file: File,
  commandId: string,
  discipline?: string,
) {
  const form = new FormData();
  form.append("commandId", commandId);
  form.append("discipline", discipline ?? "");
  form.append("file", file, file.name);
  form.append("kind", kind);
  form.append("ncrId", ncrId);
  form.append("recordId", recordId);
  const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/site-ncrs/evidence`, {
    method: "POST",
    headers: { "X-CSRF-Token": csrf() },
    body: form,
  });
  const body = (await response.json().catch(() => null)) as { fileVersionId?: string } | null;
  return response.ok && UUID.test(body?.fileVersionId ?? "") ? (body?.fileVersionId ?? null) : null;
}

export function SiteNcrWorkflow({ locale, timeZone }: { locale: DashboardLocale; timeZone: string }) {
  const copy = dashboardMessages[locale].siteNcrWorkflow;
  const previewCopy = dashboardMessages[locale].siteInspection;
  const navigation = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const search = useSearchParams();
  const contractId = search.get("contractId") ?? "";
  const projectId = search.get("projectId") ?? "";
  // Owner rule 17 Dec 2026: an NCR step refused because it is someone else's names them and tells them.
  const [refusal, setRefusal] = useState<Blocker | null>(null);
  const blockerCopy = executionBlockerCopy[locale];
  const [state, setState] = useState<"loading" | "ready" | "hidden" | "unavailable">("loading");
  const [raiseDisciplines, setRaiseDisciplines] = useState<string[]>([]);
  useEffect(() => {
    if (!UUID.test(contractId)) return;
    let alive = true;
    void fetch(`/api/contracts/${encodeURIComponent(contractId)}/site-ncrs/raise-options`, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body) => {
        if (!alive || !Array.isArray(body?.disciplines)) return;
        const allowed = (body.disciplines as unknown[]).filter((name): name is string => typeof name === "string");
        setRaiseDisciplines(allowed);
        if (allowed[0] && !allowed.includes("Structural")) setDiscipline(allowed[0] as Discipline);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [contractId]);
  const [items, setItems] = useState<Ncr[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const seenCursors = useRef<Set<string>>(new Set());
  const [loadingMore, setLoadingMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [ncrId, setNcrId] = useState("");
  const [raiseCommandId, setRaiseCommandId] = useState("");
  const [raiseUploadCommandId, setRaiseUploadCommandId] = useState("");
  const [raiseFileVersionId, setRaiseFileVersionId] = useState("");
  const [discipline, setDiscipline] = useState<Discipline>("Structural");
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const [severity, setSeverity] = useState("");
  const [correctiveAction, setCorrectiveAction] = useState("");
  const [deadline, setDeadline] = useState("");
  const [observationFile, setObservationFile] = useState<File | null>(null);
  // Spec 348 phase 5: filled in from a pin on a drawing; the picture of the marked area is the observation evidence.
  const [fromPin, setFromPin] = useState<string | null>(null);
  const [pinPicture, setPinPicture] = useState<File | null>(null);
  const handoffTried = useRef(false);
  // Spec 351, design C: with the assistant on, the raise form sits behind "Fill in by hand".
  const [assistantOn, setAssistantOn] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [assistantNotes, setAssistantNotes] = useState<SiteAssistantNotes | null>(null);
  // The form starts on Structural; the assistant only hears about a discipline someone actually chose.
  const [disciplineChosen, setDisciplineChosen] = useState(false);
  const assistantWords = issueAssistantCopy.ncr[locale];
  const manualHidden = assistantOn && !manualOpen;
  const showReview = manualHidden && assistantNotes !== null;
  // Spec 357: the agent panel fills this form; the person checks the review card and presses Send.
  useAgentFill("ncr", contractId || null, state === "ready" && assistantOn, (fill) => {
    if (fill.photo) takeAssistantPhoto(fill.photo);
    applyAssistantDraft(fill.draft as NcrDraft, { observations: fill.observations });
    window.setTimeout(
      () => document.querySelector("[data-testid=site-ncr-review]")?.scrollIntoView({ block: "center" }),
      300,
    );
  });
  // Spec 347 phase 3: one set of ids per NCR version being answered, reused on every retry (and by the phone's outbox)
  // so a resend after a lost answer never files the response twice. Cleared once the response is accepted.
  const responseIds = useRef(
    new Map<string, { responseId: string; commandId: string; uploadId: string; fileVersionId: string | null }>(),
  );
  const outboxCopy = siteOutboxCopy[locale];
  const [ncrsKeptAt, setNcrsKeptAt] = useState<string | null>(null);
  const ncrSavedOnSite = useSavedOnSite(
    contractId,
    "ncr",
    items.map((item) => item.ref.recordId),
  );

  useEffect(() => {
    if (state !== "ready" || !UUID.test(contractId) || handoffTried.current) return;
    handoffTried.current = true;
    const handoff = takeMarkupHandoff("ncr", contractId);
    if (!handoff) return;
    const words = markupHandoffCopy[locale];
    const match = disciplines.find((value) => value.toLowerCase() === handoff.discipline.toLowerCase());
    if (match) {
      setDiscipline(match);
      setDisciplineChosen(true);
    }
    setLocation(fillHandoff(words.location, handoff, locale).slice(0, 255));
    setDescription(fillHandoff(words.body, handoff, locale));
    setFromPin(fillHandoff(words.filledFrom, handoff, locale));
    navigation.markDirty("site-ncr-raise");
    void handoffPictureFile(handoff).then((picture) => {
      if (!picture) return;
      setObservationFile(picture);
      setPinPicture(picture);
    });
    window.requestAnimationFrame(() =>
      document
        .getElementById("site-ncr-workflow")
        ?.querySelector("form:last-of-type")
        ?.scrollIntoView({ block: "start" }),
    );
  }, [state, contractId, locale, navigation]);

  // Tapping a review line opens the full raise form at that field.
  function editRaiseField(id: string) {
    setManualOpen(true);
    requestAnimationFrame(() => {
      const field = document.getElementById(id);
      field?.scrollIntoView({ block: "center" });
      field?.focus();
    });
  }

  // Spec 351: the photo taken in the assistant panel is the NCR's evidence photo.
  function takeAssistantPhoto(picture: File) {
    setObservationFile(picture);
    setPinPicture(null);
    navigation.markDirty("site-ncr-raise");
  }

  function applyAssistantDraft(draft: NcrDraft, notes: SiteAssistantNotes) {
    setAssistantNotes(notes);
    const match = disciplines.find((value) => value === draft.discipline);
    if (match) {
      setDiscipline(match);
      setDisciplineChosen(true);
    }
    setSeverity((draft.severity ?? "").slice(0, 32));
    setLocation((draft.location ?? "").slice(0, 255));
    setDescription((draft.description ?? "").slice(0, 10000));
    setCorrectiveAction((draft.correctiveAction ?? "").slice(0, 10000));
    if (draft.deadline) setDeadline(draft.deadline);
    navigation.markDirty("site-ncr-raise");
  }

  // The deadline as the engineer will read it (project time, as typed in the form).
  function deadlineText(value: string) {
    const at = new Date(`${value}:00Z`);
    if (!value || Number.isNaN(at.getTime())) return "";
    return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    }).format(at);
  }

  function markNcrDraft(key: string) {
    navigation.markDirty(key);
  }

  const refresh = useCallback(
    async (alive?: () => boolean) => {
      if (!UUID.test(contractId)) return setState("hidden");
      try {
        const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/site-ncrs`, {
          cache: "no-store",
        });
        const body = (await response.json().catch(() => null)) as ListResult | null;
        if (alive && !alive()) return;
        if (response.status === 401 || response.status === 403 || response.status === 404) return setState("hidden");
        if (
          !response.ok ||
          !Array.isArray(body?.items) ||
          (body.nextCursor !== null && typeof body.nextCursor !== "string")
        )
          return setState("unavailable");
        // Spec 347: the first page is kept on the phone for reading without signal.
        void keepSiteList(`ncrs:${contractId}`, body.items);
        setNcrsKeptAt(null);
        setItems(body.items);
        setNextCursor(body.nextCursor ?? null);
        seenCursors.current = new Set(body.nextCursor ? [body.nextCursor] : []);
        setState("ready");
      } catch {
        const kept = await readSiteList<Ncr[]>(`ncrs:${contractId}`);
        if (alive && !alive()) return;
        if (!kept || !Array.isArray(kept.value)) return setState("unavailable");
        setNcrsKeptAt(kept.savedAt);
        setItems(kept.value);
        setNextCursor(null);
        setState("ready");
      }
    },
    [contractId],
  );

  const loadMore = useCallback(async () => {
    if (!nextCursor || busy || loadingMore) return;
    setLoadingMore(true);
    try {
      const query = new URLSearchParams({ cursor: nextCursor });
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/site-ncrs?${query.toString()}`, {
        cache: "no-store",
      });
      const body = (await response.json().catch(() => null)) as ListResult | null;
      if (
        !response.ok ||
        !Array.isArray(body?.items) ||
        (body.nextCursor !== null && typeof body.nextCursor !== "string")
      ) {
        setMessage(copy.history.loadMoreFailed);
        return;
      }
      if (body.nextCursor && seenCursors.current.has(body.nextCursor)) {
        setNextCursor(null);
        setMessage(copy.history.loadMoreFailed);
        return;
      }
      if (body.nextCursor) seenCursors.current.add(body.nextCursor);
      const incoming = body.items ?? [];
      setItems((current) => {
        const existing = new Set(current.map((item) => item.ref.recordId));
        return [
          ...current,
          ...incoming.filter((item) => {
            if (existing.has(item.ref.recordId)) return false;
            existing.add(item.ref.recordId);
            return true;
          }),
        ];
      });
      setNextCursor(body.nextCursor ?? null);
    } catch {
      setMessage(copy.history.loadMoreFailed);
    } finally {
      setLoadingMore(false);
    }
  }, [busy, contractId, copy.history.loadMoreFailed, loadingMore, nextCursor]);

  useEffect(() => {
    let alive = true;
    void refresh(() => alive);
    return () => {
      alive = false;
    };
  }, [refresh]);

  async function raise(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!observationFile || !deadline || busy) return;
    const deadlineAt = apiDateTime(projectDateTimeInputToIso(deadline, timeZone));
    if (!deadlineAt) {
      setMessage(dashboardMessages[locale].projectTimeInputInvalid);
      return;
    }
    setBusy(true);
    setMessage("");
    setRefusal(null);
    const id = ncrId || crypto.randomUUID();
    const uploadKey = raiseUploadCommandId || crypto.randomUUID();
    const commandKey = raiseCommandId || crypto.randomUUID();
    setNcrId(id);
    setRaiseUploadCommandId(uploadKey);
    setRaiseCommandId(commandKey);
    const command = {
      ncrId: id,
      commandId: commandKey,
      discipline,
      location,
      description,
      severity,
      correctiveAction,
      deadlineAt,
    };
    const clearRaise = () => {
      setNcrId("");
      setRaiseCommandId("");
      setRaiseUploadCommandId("");
      setRaiseFileVersionId("");
      setObservationFile(null);
      setFromPin(null);
      setPinPicture(null);
      setLocation("");
      setDescription("");
      setSeverity("");
      setCorrectiveAction("");
      setDeadline("");
      setAssistantNotes(null);
      setManualOpen(false);
      setDisciplineChosen(false);
      navigation.clearDirty("site-ncr-raise");
    };
    // Spec 347: with no signal the NCR is kept on the phone with the same ids and sent when signal returns.
    const keepOnPhone = async () => {
      const kept = await queueOutboxItem(
        ncrRaiseOutboxItem({
          contractId,
          ncrId: id,
          uploadKey,
          file: observationFile,
          fileVersionId: raiseFileVersionId || null,
          command,
          label: `${location} · ${severity}`.trim(),
          now: new Date(),
        }),
      );
      if (!kept) return setMessage(outboxCopy.couldNotKeep);
      clearRaise();
      setMessage(outboxCopy.keptOnPhone);
    };
    if (navigator.onLine === false) {
      try {
        await keepOnPhone();
      } finally {
        setBusy(false);
      }
      return;
    }
    try {
      let fileVersionId = raiseFileVersionId;
      if (!fileVersionId) {
        fileVersionId = (await upload(contractId, id, "ncr", id, observationFile, uploadKey, discipline)) ?? "";
        if (!fileVersionId) {
          setMessage(copy.messages.raiseEvidenceUnconfirmed);
          return;
        }
        setRaiseFileVersionId(fileVersionId);
      }
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/site-ncrs/raise`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf() },
        body: JSON.stringify({ ...command, evidenceFileVersionIds: [fileVersionId] }),
      });
      if (await refusedForRole(response)) {
        setRefusal({ kind: "site.ncr-needs-re", subjectId: contractId, reason: blockerCopy.ncrRaiseNeedsRe });
        return;
      }
      if (!response.ok) {
        setMessage(
          failureMessage(
            response.status,
            copy.messages.raiseForbidden,
            copy.messages.raiseConflict,
            copy.messages.raiseFailed,
          ),
        );
        return;
      }
      setMessage(copy.messages.raiseSucceeded);
      markAgentFormSent({ form: "ncr", contractId, label: "" });
      clearRaise();
      await refresh();
    } catch (error) {
      if (isOfflineError(error, navigator.onLine)) await keepOnPhone();
      else setMessage(copy.messages.raiseInterrupted);
    } finally {
      setBusy(false);
    }
  }

  async function respond(ncr: Ncr, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const actionTaken = String(form.get("actionTaken") ?? "").trim();
    const file = form.get("evidence") as File | null;
    if (!actionTaken || !file || busy) return;
    setBusy(true);
    setMessage("");
    setRefusal(null);
    const idsKey = `${ncr.ref.recordId}:${ncr.ref.businessVersion}`;
    const ids = responseIds.current.get(idsKey) ?? {
      responseId: crypto.randomUUID(),
      commandId: crypto.randomUUID(),
      uploadId: crypto.randomUUID(),
      fileVersionId: null,
    };
    responseIds.current.set(idsKey, ids);
    const { responseId, commandId, uploadId } = ids;
    const command = {
      businessVersion: ncr.ref.businessVersion,
      responseBusinessVersion: (ncr.latestResponseRef?.businessVersion ?? 0) + 1,
      actionTaken,
      completedAt: isoNow(),
    };
    const keepOnPhone = async () => {
      const kept = await queueOutboxItem(
        ncrResponseOutboxItem({
          contractId,
          ncrId: ncr.ref.recordId,
          ids,
          file,
          command,
          label: ncr.location,
          now: new Date(),
        }),
      );
      if (!kept) return setMessage(outboxCopy.couldNotKeep);
      responseIds.current.delete(idsKey);
      navigation.clearDirty(`site-ncr-${ncr.ref.recordId}-response`);
      setMessage(outboxCopy.keptOnPhone);
    };
    if (navigator.onLine === false) {
      try {
        await keepOnPhone();
      } finally {
        setBusy(false);
      }
      return;
    }
    try {
      const fileVersionId =
        ids.fileVersionId ?? (await upload(contractId, ncr.ref.recordId, "response", responseId, file, uploadId));
      if (!fileVersionId) {
        setMessage(copy.messages.responseEvidenceFailed);
        return;
      }
      ids.fileVersionId = fileVersionId;
      const response = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/site-ncrs/${encodeURIComponent(ncr.ref.recordId)}/respond`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf() },
          body: JSON.stringify({ ...command, commandId, responseId, evidenceFileVersionIds: [fileVersionId] }),
        },
      );
      if (await refusedForRole(response)) {
        setRefusal({
          kind: "site.ncr-needs-contractor",
          subjectId: contractId,
          reason: blockerCopy.ncrRespondNeedsContractor,
        });
        return;
      }
      if (!response.ok) {
        setMessage(
          failureMessage(
            response.status,
            copy.messages.responseForbidden,
            copy.messages.responseConflict,
            copy.messages.responseFailed,
          ),
        );
        return;
      }
      setMessage(copy.messages.responseSucceeded);
      responseIds.current.delete(idsKey);
      navigation.clearDirty(`site-ncr-${ncr.ref.recordId}-response`);
      await refresh();
    } catch (error) {
      if (isOfflineError(error, navigator.onLine)) await keepOnPhone();
      else setMessage(copy.messages.responseInterrupted);
    } finally {
      setBusy(false);
    }
  }

  async function review(ncr: Ncr, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ncr.latestResponseRef || busy) return;
    const form = new FormData(event.currentTarget);
    const decision = String(form.get("decision") ?? "further-instructions") as "closed" | "further-instructions";
    const reason = String(form.get("reason") ?? "").trim();
    const furtherInstructions = String(form.get("furtherInstructions") ?? "").trim();
    const file = form.get("evidence") as File | null;
    if (!reason) {
      setMessage(copy.messages.reviewReasonRequired);
      return;
    }
    if (decision === "closed" && !file) {
      setMessage(copy.messages.closureEvidenceRequired);
      return;
    }
    if (decision === "further-instructions" && !furtherInstructions) {
      setMessage(copy.messages.furtherInstructionsRequired);
      return;
    }
    setBusy(true);
    setMessage("");
    setRefusal(null);
    const decisionId = crypto.randomUUID();
    const commandId = crypto.randomUUID();
    try {
      let evidenceFileVersionIds: string[] = [];
      if (file) {
        const fileVersionId = await upload(
          contractId,
          ncr.ref.recordId,
          "decision",
          decisionId,
          file,
          crypto.randomUUID(),
        );
        if (!fileVersionId) {
          setMessage(copy.messages.decisionEvidenceFailed);
          return;
        }
        evidenceFileVersionIds = [fileVersionId];
      }
      const response = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/site-ncrs/${encodeURIComponent(ncr.ref.recordId)}/review`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf() },
          body: JSON.stringify({
            businessVersion: ncr.ref.businessVersion,
            commandId,
            decisionId,
            responseId: ncr.latestResponseRef.recordId,
            responseBusinessVersion: ncr.latestResponseRef.businessVersion,
            decision,
            reason,
            furtherInstructions: decision === "further-instructions" ? furtherInstructions : null,
            evidenceFileVersionIds,
          }),
        },
      );
      if (await refusedForRole(response)) {
        setRefusal({ kind: "site.ncr-needs-re", subjectId: contractId, reason: blockerCopy.ncrReviewNeedsRe });
        return;
      }
      if (!response.ok) {
        setMessage(
          failureMessage(
            response.status,
            copy.messages.reviewForbidden,
            copy.messages.reviewConflict,
            copy.messages.reviewFailed,
          ),
        );
        return;
      }
      setMessage(decision === "closed" ? copy.messages.reviewClosed : copy.messages.reviewFurtherInstructions);
      navigation.clearDirty(`site-ncr-${ncr.ref.recordId}-review`);
      await refresh();
    } catch {
      setMessage(copy.messages.reviewInterrupted);
    } finally {
      setBusy(false);
    }
  }

  async function changeDeadline(ncr: Ncr, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const deadlineAt = String(form.get("deadlineAt") ?? "");
    const reason = String(form.get("reason") ?? "").trim();
    if (!deadlineAt || !reason) {
      setMessage(copy.messages.deadlineReasonRequired);
      return;
    }
    if (busy) return;
    const deadlineAtIso = apiDateTime(projectDateTimeInputToIso(deadlineAt, timeZone));
    if (!deadlineAtIso) {
      setMessage(dashboardMessages[locale].projectTimeInputInvalid);
      return;
    }
    setBusy(true);
    setMessage("");
    setRefusal(null);
    try {
      const response = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/site-ncrs/${encodeURIComponent(ncr.ref.recordId)}/deadline`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf() },
          body: JSON.stringify({
            businessVersion: ncr.ref.businessVersion,
            commandId: crypto.randomUUID(),
            revisionId: crypto.randomUUID(),
            deadlineAt: deadlineAtIso,
            reason,
          }),
        },
      );
      if (!response.ok) {
        setMessage(
          failureMessage(
            response.status,
            copy.messages.deadlineForbidden,
            copy.messages.deadlineConflict,
            copy.messages.deadlineFailed,
          ),
        );
        return;
      }
      setMessage(copy.messages.deadlineChanged);
      navigation.clearDirty(`site-ncr-${ncr.ref.recordId}-deadline`);
      await refresh();
    } catch {
      setMessage(copy.messages.deadlineInterrupted);
    } finally {
      setBusy(false);
    }
  }

  // Owner decision 9 Dec 2026 (hide unusable): a part this account cannot use is left out, not shown as a refusal.
  if (state === "hidden") return null;
  if (state !== "ready") {
    const status = state === "loading" ? copy.loading : copy.unavailable;
    return (
      <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
        <CardHeader>
          <CardTitle>{copy.title}</CardTitle>
          <CardDescription>{copy.description}</CardDescription>
        </CardHeader>
        <CardContent>
          <p role="status">{status}</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>{copy.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {navigation.hasUnsavedChanges ? (
          <p role="status" className="text-sm text-muted-foreground">
            {copy.unsavedChanges}
          </p>
        ) : null}
        {ncrsKeptAt ? (
          <p role="status" className="text-sm text-muted-foreground">
            {outboxCopy.listFromPhone.replace("{when}", formatProjectDateTime(ncrsKeptAt, locale, timeZone))}
          </p>
        ) : null}
        {items.length === 0 ? <p role="status">{copy.history.empty}</p> : null}
        {items.map((item) => (
          <details
            key={item.ref.recordId}
            id={`site-ncr-${item.ref.recordId}`}
            className="rounded-md border p-4"
            open={item.state === "open"}
          >
            <summary className="cursor-pointer font-medium">
              {item.severity} · {copy.history.states[item.state]} · {item.location}
            </summary>
            <div className="mt-3 flex flex-col gap-2 text-sm">
              <SavedOnSiteLine time={ncrSavedOnSite.get(item.ref.recordId)} locale={locale} timeZone={timeZone} />
              <p dir="auto">{item.description}</p>
              <p>
                {copy.history.requiredAction.replace("{action}", "")}
                <bdi dir="auto">{item.correctiveAction ?? copy.history.noCorrectiveAction}</bdi>
              </p>
              <p className="text-muted-foreground">
                {interpolate(copy.history.metadata, {
                  discipline: copy.raise.disciplines[item.discipline as Discipline] ?? item.discipline,
                  issuedAt: formatProjectDateTime(item.issuedAt, locale, timeZone),
                  ageHours: new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(item.ageHours),
                  deadlineAt: formatProjectDateTime(item.deadlineAt, locale, timeZone),
                })}
              </p>
              <p className="text-muted-foreground">
                {copy.history.originalDeadline}: {formatProjectDateTime(item.originalDeadlineAt, locale, timeZone)}
              </p>
              <div>
                <p className="text-muted-foreground">
                  {interpolate(copy.history.evidenceCount, {
                    count: new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(item.evidenceCount),
                    contractId: item.contractId,
                  })}
                </p>
                {item.evidence.length > 0 ? (
                  <ul className="mt-1 list-inside list-disc">
                    {item.evidence.map((entry, index) => (
                      <li key={`${contractId}:${item.ref.recordId}:${entry.kind}:${entry.fileVersionId}`}>
                        <SiteEvidencePreview
                          closeLabel={previewCopy.closePreview}
                          downloadLabel={previewCopy.openOrDownloadFile}
                          failedLabel={previewCopy.previewFailed}
                          href={`/api/contracts/${encodeURIComponent(contractId)}/site-ncrs/${encodeURIComponent(item.ref.recordId)}/evidence/${entry.kind}/${encodeURIComponent(entry.fileVersionId)}`}
                          label={previewCopy.evidenceFor.replace(
                            "{number}",
                            new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(index + 1),
                          )}
                          loadingLabel={previewCopy.previewLoading}
                          previewLabel={previewCopy.previewFile}
                          unsupportedLabel={previewCopy.previewUnsupported}
                        />
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
              {item.deadlineRevisions.length ? (
                <div className="flex flex-col gap-2 border-t pt-3">
                  <h3 className="font-medium">{copy.history.deadlineHistory}</h3>
                  <ol className="space-y-2">
                    {item.deadlineRevisions.map((revision) => (
                      <li
                        key={`${revision.ref.recordId}:${revision.ref.businessVersion}`}
                        className="rounded-md bg-muted/40 p-3 text-sm"
                      >
                        <p>
                          {formatProjectDateTime(revision.previousDeadlineAt, locale, timeZone)} →{" "}
                          {formatProjectDateTime(revision.revisedDeadlineAt, locale, timeZone)}
                        </p>
                        <p className="mt-1 text-muted-foreground">
                          {copy.history.deadlineReason}: <bdi dir="auto">{revision.reason}</bdi>
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {copy.history.deadlineAuthority}: <bdi dir="ltr">{revision.authorityRole}</bdi> ·{" "}
                          <bdi dir="ltr">{revision.decidedByAccountId}</bdi> ·{" "}
                          {formatProjectDateTime(revision.decidedAt, locale, timeZone)}
                        </p>
                      </li>
                    ))}
                  </ol>
                </div>
              ) : null}
              {item.state === "open" ? (
                <div className="grid grid-cols-1 gap-4 border-t pt-4 md:grid-cols-2">
                  {item.canChangeDeadline ? (
                    <form
                      className="flex flex-col gap-3"
                      onChange={() => markNcrDraft(`site-ncr-${item.ref.recordId}-deadline`)}
                      onSubmit={(event) => void changeDeadline(item, event)}
                    >
                      <h3 className="font-medium">{copy.deadlineChange.title}</h3>
                      <ProjectTimeZoneNote
                        locale={locale}
                        timeZone={timeZone}
                        className="text-muted-foreground text-xs"
                      />
                      <Label>
                        {copy.deadlineChange.deadline}
                        <Input name="deadlineAt" type="datetime-local" required disabled={busy} />
                      </Label>
                      <Label>
                        {copy.deadlineChange.reason}
                        <Textarea name="reason" required maxLength={10000} disabled={busy} />
                      </Label>
                      <Button type="submit" disabled={busy}>
                        {busy ? copy.deadlineChange.saving : copy.deadlineChange.submit}
                      </Button>
                    </form>
                  ) : null}
                  <form
                    className="flex flex-col gap-3"
                    onChange={() => markNcrDraft(`site-ncr-${item.ref.recordId}-response`)}
                    onSubmit={(event) => void respond(item, event)}
                  >
                    <h3 className="font-medium">{copy.response.title}</h3>
                    <Label>
                      {copy.response.actionTaken}
                      <Textarea name="actionTaken" required maxLength={10000} disabled={busy} />
                    </Label>
                    <Label>
                      {copy.response.evidence}
                      <FileDropInput name="evidence" type="file" required disabled={busy} />
                    </Label>
                    <Button type="submit" disabled={busy}>
                      {copy.response.submit}
                    </Button>
                  </form>
                  {item.latestResponseRef ? (
                    <form
                      className="flex flex-col gap-3"
                      onChange={() => markNcrDraft(`site-ncr-${item.ref.recordId}-review`)}
                      onSubmit={(event) => void review(item, event)}
                    >
                      <h3 className="font-medium">{copy.review.title}</h3>
                      <Label>
                        {copy.review.decision}
                        <NativeSelect name="decision" defaultValue="further-instructions" disabled={busy}>
                          <option value="further-instructions">{copy.review.furtherInstructionsOption}</option>
                          <option value="closed">{copy.review.closeOption}</option>
                        </NativeSelect>
                      </Label>
                      <Label>
                        {copy.review.reason}
                        <Textarea name="reason" required maxLength={10000} disabled={busy} />
                      </Label>
                      <Label>
                        {copy.review.furtherInstructions}
                        <Textarea name="furtherInstructions" maxLength={10000} disabled={busy} />
                      </Label>
                      <Label>
                        {copy.review.closureEvidence}
                        <FileDropInput name="evidence" type="file" disabled={busy} />
                      </Label>
                      <Button type="submit" disabled={busy}>
                        {copy.review.record}
                      </Button>
                    </form>
                  ) : null}
                </div>
              ) : null}
            </div>
          </details>
        ))}
        {nextCursor ? (
          <Button type="button" variant="outline" onClick={() => void loadMore()} disabled={busy || loadingMore}>
            {loadingMore ? copy.history.loadingMore : copy.history.loadMore}
          </Button>
        ) : null}
        {/* Owner request 20 Dec 2026: only someone the raise command accepts (the Resident Engineer) sees this form. */}
        {raiseDisciplines.length > 0 ? (
          <form
            className="flex flex-col gap-3 border-t pt-5"
            onChange={() => navigation.markDirty("site-ncr-raise")}
            onSubmit={(event) => void raise(event)}
            onInvalidCapture={() => setManualOpen(true)}
          >
            <h3 className="font-medium">{copy.raise.title}</h3>
            <p className="text-muted-foreground text-sm">{copy.raise.description}</p>
            {fromPin ? (
              <p role="status" className="rounded-md border bg-muted/40 p-3 text-sm">
                {fromPin}
              </p>
            ) : null}
            {UUID.test(contractId) ? (
              <SiteInspectionAssistant<NcrDraft>
                contractId={contractId}
                locale={locale}
                csrf={csrf()}
                photo={observationFile?.type.startsWith("image/") ? observationFile : null}
                onPhoto={takeAssistantPhoto}
                onDraft={applyAssistantDraft}
                onAvailability={setAssistantOn}
                onFallback={() => setManualOpen(true)}
                endpoint="site-issue-assistant/ncr"
                words={assistantWords}
                currentForm={() => ({
                  discipline: disciplineChosen ? discipline : "",
                  severity,
                  location,
                  description,
                  correctiveAction,
                  deadline,
                })}
                testId="site-ncr-assistant"
              />
            ) : null}
            {showReview ? (
              <AssistantReviewCard
                id="site-ncr-review"
                words={assistantWords}
                observations={assistantNotes?.observations ?? []}
                onEdit={editRaiseField}
                rows={[
                  {
                    field: "site-ncr-discipline",
                    label: copy.raise.discipline,
                    value: copy.raise.disciplines[discipline],
                  },
                  {
                    field: "site-ncr-severity",
                    label: copy.raise.severity,
                    value:
                      assistantWords.severities[severity.trim() as keyof typeof assistantWords.severities] ??
                      severity.trim(),
                  },
                  { field: "site-ncr-location", label: copy.raise.location, value: location.trim() },
                  { field: "site-ncr-description", label: copy.raise.descriptionLabel, value: description.trim() },
                  { field: "site-ncr-corrective", label: copy.raise.correctiveAction, value: correctiveAction.trim() },
                  {
                    field: "site-ncr-deadline",
                    label: copy.raise.deadline,
                    value: deadlineText(deadline),
                    missing: assistantWords.noDeadline,
                  },
                ]}
              />
            ) : null}
            {manualHidden ? (
              <Button type="button" variant="link" className="self-start px-0" onClick={() => setManualOpen(true)}>
                {showReview ? assistantWords.editAll : assistantWords.byHand}
              </Button>
            ) : null}
            <div hidden={manualHidden} className="flex flex-col gap-3">
              <ProjectTimeZoneNote locale={locale} timeZone={timeZone} className="text-muted-foreground text-xs" />
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <Label>
                  {copy.raise.discipline}
                  <NativeSelect
                    id="site-ncr-discipline"
                    value={discipline}
                    onChange={(event) => {
                      setDiscipline(event.target.value as Discipline);
                      setDisciplineChosen(true);
                      navigation.markDirty("site-ncr-raise");
                    }}
                    disabled={busy}
                  >
                    {disciplines
                      .filter((value) => raiseDisciplines.includes(value))
                      .map((value) => (
                        <option key={value} value={value}>
                          {copy.raise.disciplines[value]}
                        </option>
                      ))}
                  </NativeSelect>
                </Label>
                <Label>
                  {copy.raise.severity}
                  <Input
                    id="site-ncr-severity"
                    value={severity}
                    onChange={(event) => {
                      setSeverity(event.target.value);
                      navigation.markDirty("site-ncr-raise");
                    }}
                    maxLength={32}
                    required
                    disabled={busy}
                  />
                </Label>
                <Label>
                  {copy.raise.location}
                  <Input
                    id="site-ncr-location"
                    value={location}
                    onChange={(event) => {
                      setLocation(event.target.value);
                      navigation.markDirty("site-ncr-raise");
                    }}
                    maxLength={255}
                    required
                    disabled={busy}
                  />
                </Label>
                <Label>
                  {copy.raise.deadline}
                  <Input
                    id="site-ncr-deadline"
                    type="datetime-local"
                    value={deadline}
                    onChange={(event) => {
                      setDeadline(event.target.value);
                      navigation.markDirty("site-ncr-raise");
                    }}
                    required
                    disabled={busy}
                  />
                </Label>
              </div>
              <Label>
                {copy.raise.descriptionLabel}
                <Textarea
                  id="site-ncr-description"
                  value={description}
                  onChange={(event) => {
                    setDescription(event.target.value);
                    navigation.markDirty("site-ncr-raise");
                  }}
                  maxLength={10000}
                  required
                  disabled={busy}
                />
              </Label>
              <Label>
                {copy.raise.correctiveAction}
                <Textarea
                  id="site-ncr-corrective"
                  value={correctiveAction}
                  onChange={(event) => {
                    setCorrectiveAction(event.target.value);
                    navigation.markDirty("site-ncr-raise");
                  }}
                  maxLength={10000}
                  required
                  disabled={busy}
                />
              </Label>
              <Label>
                {copy.raise.observationEvidence}
                <FileDropInput
                  type="file"
                  required={!observationFile}
                  disabled={busy}
                  onChange={(event) => {
                    setObservationFile(event.target.files?.[0] ?? pinPicture);
                    navigation.markDirty("site-ncr-raise");
                  }}
                />
                {observationFile && observationFile === pinPicture ? (
                  <PinPicturePreview
                    file={observationFile}
                    caption={markupHandoffCopy[locale].pictureAttached.replace("{name}", observationFile.name)}
                  />
                ) : null}
              </Label>
            </div>
            <Button type="submit" hidden={manualHidden && !showReview} disabled={busy || state !== "ready"}>
              {busy ? copy.raise.saving : copy.raise.submit}
            </Button>
          </form>
        ) : null}
        <div className="flex items-center gap-3">
          <Button type="button" variant="outline" disabled={busy} onClick={() => void refresh()}>
            {copy.raise.refresh}
          </Button>
          {message ? (
            <p role="status" aria-live="polite" className="text-sm">
              {message}
            </p>
          ) : null}
        </div>
        {refusal && UUID.test(projectId) ? (
          <BlockerHelp projectId={projectId} blockers={[refusal]} notify title={blockerCopy.siteTitle} />
        ) : null}
        {refusal && !UUID.test(projectId) ? (
          <p role="alert" className="text-sm">
            {refusal.reason}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
