"use client";

import { useEffect, useRef, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { CheckCircle2, FileUp, Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import {
  type DashboardLocale,
  type DashboardLocaleCopy,
  type dashboardMessages,
  interpolate,
} from "@/lib/i18n/dashboard-locale";
import { DRAWING_TYPE_KEYS, drawingUploadCopy } from "@/lib/i18n/drawing-upload-copy";
import { drawingWorkspaceCopy } from "@/lib/i18n/drawing-workspace-copy";

// Owner request 16 Dec 2026: the old form asked for the CAD file as typed text and sat folded at the bottom of
// the page. Now one card near the top takes the real file; one press registers the drawing, reserves its first
// revision and uploads the file. A step that already worked is not repeated when the person retries.

type Copy = DashboardLocaleCopy<typeof dashboardMessages.en.workspace.design.drawingRegistration>;
type Discipline = keyof Copy["disciplines"];

const DISCIPLINE_KEYS: Discipline[] = ["architectural", "structural", "mep", "low-current", "civil"];
const OPEN_EVENT = "blueprint:open-upload-drawing";
const CARD_ID = "upload-drawing";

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

function messageForStatus(status: string, copy: Copy): string {
  if (status === "unauthenticated") return copy.sessionExpired;
  if (status === "forbidden") return copy.denied;
  if (status === "inaccessible") return copy.inaccessible;
  if (status === "duplicate") return copy.duplicate;
  if (status === "frozen") return copy.frozen;
  if (status === "conflict") return copy.conflict;
  if (status === "invalid") return copy.invalid;
  return copy.unavailable;
}

/** Reads "ZH-A-101_P01_Ground-Floor-Plan.dxf" as number ZH-A-101 and revision P01; the title is the whole file name
 * without its extension (owner choice 16 Dec 2026). */
function readFileName(name: string): { number: string; revision: string; title: string; discipline: Discipline | "" } {
  const base = name.replace(/\.[^.]+$/, "").trim();
  const parts = base.split(/[_\s]+/).filter(Boolean);
  const number = parts.shift() ?? "";
  const revisionIndex = parts.findIndex((part) => /^[PCRT]?\d{1,3}$/i.test(part));
  const revision = revisionIndex >= 0 ? parts.splice(revisionIndex, 1)[0].toUpperCase() : "";
  const title = base;
  const letter = number.split("-")[1]?.charAt(0).toUpperCase() ?? "";
  const byLetter: Record<string, Discipline> = {
    A: "architectural",
    S: "structural",
    M: "mep",
    E: "mep",
    P: "mep",
    L: "low-current",
    C: "civil",
  };
  return { number, revision, title, discipline: byLetter[letter] ?? "" };
}

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** The header button: opens the card and brings it into view. */
export function UploadDrawingButton({ locale }: { locale: DashboardLocale }) {
  return (
    <Button
      type="button"
      onClick={() => {
        window.dispatchEvent(new Event(OPEN_EVENT));
        document.getElementById(CARD_ID)?.scrollIntoView({ behavior: "smooth", block: "start" });
      }}
    >
      <Upload aria-hidden="true" />
      {drawingUploadCopy[locale].headerButton}
    </Button>
  );
}

type Progress = {
  drawingId: string | null;
  drawingNumber: string | null;
  revisionId: string | null;
  partial: { fileVersionId: string; attachCommandId: string } | null;
};
const EMPTY_PROGRESS: Progress = { drawingId: null, drawingNumber: null, revisionId: null, partial: null };

export function DrawingRegistrationForm({
  projectId,
  locale,
  copy,
  prefix,
}: {
  projectId: string;
  locale: DashboardLocale;
  copy: Copy;
  prefix: string | null;
}) {
  const t = drawingUploadCopy[locale];
  const sheet = drawingWorkspaceCopy[locale].sheetDetails;
  const router = useRouter();
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const dirtyKey = "design-drawing-upload";
  const fileInput = useRef<HTMLInputElement>(null);
  const commands = useRef<{
    register: string | null;
    reserve: string | null;
    upload: { upload: string; attach: string } | null;
  }>({ register: null, reserve: null, upload: null });

  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [filled, setFilled] = useState(false);
  const [discipline, setDiscipline] = useState<Discipline | "">("");
  const [number, setNumber] = useState("");
  const [title, setTitle] = useState("");
  const [drawingType, setDrawingType] = useState("");
  const [revision, setRevision] = useState("P01");
  const [scale, setScale] = useState("");
  const [sheetSize, setSheetSize] = useState("");
  const [projection, setProjection] = useState("");
  const [pending, setPending] = useState(false);
  const [stage, setStage] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [progress, setProgress] = useState<Progress>(EMPTY_PROGRESS);
  const [done, setDone] = useState<{ drawingId: string; number: string; code: string } | null>(null);

  const registered = progress.drawingId !== null;
  const reserved = progress.revisionId !== null;

  useEffect(() => {
    const show = () => setOpen(true);
    if (window.location.hash === `#${CARD_ID}`) show();
    window.addEventListener(OPEN_EVENT, show);
    return () => window.removeEventListener(OPEN_EVENT, show);
  }, []);

  function edited() {
    setMessage(null);
    markDirty(dirtyKey);
  }

  function chooseFile(next: File | null) {
    setFile(next);
    commands.current.upload = null;
    setProgress((current) => ({ ...current, partial: null }));
    setMessage(null);
    if (!next) return;
    markDirty(dirtyKey);
    if (registered) return;
    const guess = readFileName(next.name);
    let changed = false;
    if (!number.trim() && guess.number) {
      setNumber(guess.number);
      changed = true;
    }
    if (!title.trim() && guess.title) {
      setTitle(guess.title);
      changed = true;
    }
    if (guess.revision && revision === "P01") {
      setRevision(guess.revision);
      changed = true;
    }
    if (!discipline && guess.discipline) {
      setDiscipline(guess.discipline);
      changed = true;
    }
    if (!drawingType && /plan/i.test(guess.title)) {
      setDrawingType("Plan");
      changed = true;
    }
    setFilled(changed);
  }

  function reset() {
    commands.current = { register: null, reserve: null, upload: null };
    setFile(null);
    if (fileInput.current) fileInput.current.value = "";
    setFilled(false);
    setDiscipline("");
    setNumber("");
    setTitle("");
    setDrawingType("");
    setRevision("P01");
    setScale("");
    setSheetSize("");
    setProjection("");
    setMessage(null);
    setStage(null);
    setProgress(EMPTY_PROGRESS);
    setDone(null);
    clearDirty(dirtyKey);
  }

  async function post(url: string, init: RequestInit): Promise<{ status?: string; [key: string]: unknown }> {
    const response = await fetch(url, { method: "POST", credentials: "same-origin", ...init });
    return (await response.json()) as { status?: string; [key: string]: unknown };
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) {
      setMessage(t.fileMissing);
      return;
    }
    if (!discipline || !number.trim() || !title.trim() || !drawingType || !revision.trim()) {
      setMessage(copy.invalid);
      return;
    }
    const csrf = csrfToken();
    if (!csrf) {
      setMessage(copy.sessionExpired);
      return;
    }
    const base = `/api/design/projects/${encodeURIComponent(projectId)}/drawings`;
    setPending(true);
    setMessage(null);
    let drawingId = progress.drawingId;
    let drawingNumber = progress.drawingNumber ?? number.trim();
    let revisionId = progress.revisionId;
    try {
      if (!drawingId) {
        setStage(interpolate(t.stepRegister, { number: number.trim() }));
        commands.current.register ??= crypto.randomUUID();
        const result = await post(base, {
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
          body: JSON.stringify({
            command_id: commands.current.register,
            discipline,
            drawing_number: number.trim(),
            title: title.trim(),
            drawing_type: drawingType,
            scale: scale.trim() ? scale.trim() : null,
            ...(sheetSize.trim() ? { sheet_size: sheetSize.trim() } : {}),
            ...(projection ? { projection } : {}),
          }),
        });
        if ((result.status === "created" || result.status === "replayed") && typeof result.drawingId === "string") {
          drawingId = result.drawingId;
          drawingNumber = typeof result.drawingNumber === "string" ? result.drawingNumber : drawingNumber;
          commands.current.register = null;
          setProgress((current) => ({ ...current, drawingId, drawingNumber }));
          router.refresh();
        } else {
          if (result.status !== "unavailable") commands.current.register = null;
          setMessage(messageForStatus(result.status ?? "unavailable", copy));
          if (result.status === "unauthenticated") window.location.assign("/auth/v2/login");
          return;
        }
      }

      if (!revisionId) {
        setStage(interpolate(t.stepReserve, { code: revision.trim() }));
        commands.current.reserve ??= crypto.randomUUID();
        const result = await post(`${base}/${encodeURIComponent(drawingId)}/revisions`, {
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
          body: JSON.stringify({
            command_id: commands.current.reserve,
            revision_code: revision.trim(),
            supersedes_revision_id: null,
          }),
        });
        if ((result.status === "created" || result.status === "replayed") && typeof result.revisionId === "string") {
          revisionId = result.revisionId;
          commands.current.reserve = null;
          setProgress((current) => ({ ...current, revisionId }));
        } else {
          if (result.status !== "unavailable") commands.current.reserve = null;
          setMessage(
            result.status === "duplicate"
              ? t.revisionDuplicate
              : messageForStatus(result.status ?? "unavailable", copy),
          );
          return;
        }
      }

      setStage(interpolate(t.stepUpload, { file: file.name }));
      const endpoint = `${base}/${encodeURIComponent(drawingId)}/revisions/${encodeURIComponent(revisionId)}/evidence`;
      let result: { status?: string; [key: string]: unknown };
      if (progress.partial) {
        result = await post(endpoint, {
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
          body: JSON.stringify({
            attach_command_id: progress.partial.attachCommandId,
            file_version_id: progress.partial.fileVersionId,
          }),
        });
      } else {
        commands.current.upload ??= { upload: crypto.randomUUID(), attach: crypto.randomUUID() };
        const body = new FormData();
        body.set("upload_command_id", commands.current.upload.upload);
        body.set("attach_command_id", commands.current.upload.attach);
        body.set("file", file);
        result = await post(endpoint, { headers: { "X-CSRF-Token": csrf }, body });
      }
      if (result.status === "attached") {
        commands.current.upload = null;
        clearDirty(dirtyKey);
        setDone({ drawingId, number: drawingNumber, code: revision.trim().toUpperCase() });
        router.refresh();
      } else if (result.status === "uploaded" && typeof result.fileVersionId === "string" && commands.current.upload) {
        const attachCommandId = commands.current.upload.attach;
        const fileVersionId = result.fileVersionId;
        setProgress((current) => ({ ...current, partial: { fileVersionId, attachCommandId } }));
        setMessage(t.uploadFailed);
      } else {
        if (result.status === "conflict" || result.status === "invalid") commands.current.upload = null;
        const failures: Record<string, string> = { invalid: t.uploadInvalid, unauthenticated: copy.sessionExpired };
        setMessage(failures[result.status ?? ""] ?? t.uploadFailed);
      }
    } catch {
      setMessage(copy.network);
    } finally {
      setPending(false);
      setStage(null);
    }
  }

  const drawingHref = (drawingId: string) =>
    `/dashboard/projects/${encodeURIComponent(projectId)}/design/drawings/${encodeURIComponent(drawingId)}/revisions`;
  const selectClass = "h-9 rounded-md border border-input bg-background px-3 text-sm disabled:opacity-60";
  let dropZoneLook = "border-input hover:border-primary/60 hover:bg-muted/40";
  if (file) dropZoneLook = "border-success/50 bg-success-bg";
  if (dragging) dropZoneLook = "border-primary bg-primary/5";
  let submitLabel = registered ? t.retry : t.submit;
  if (pending) submitLabel = copy.submitting;
  const prefixWarning = prefix && number.trim() && !number.trim().toUpperCase().startsWith(prefix.toUpperCase());

  return (
    <section
      id={CARD_ID}
      lang={locale}
      dir={locale === "ar" ? "rtl" : "ltr"}
      className="bg-card scroll-mt-16 rounded-xl border p-4 shadow-xs sm:p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="bg-primary/10 text-primary grid size-10 shrink-0 place-items-center rounded-lg">
            <FileUp aria-hidden="true" className="size-5" />
          </span>
          <div className="space-y-1">
            <h2 className="font-semibold">{t.title}</h2>
            <p className="text-muted-foreground text-sm">{t.intro}</p>
          </div>
        </div>
        {open ? (
          <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)} disabled={pending}>
            {t.close}
          </Button>
        ) : (
          <Button type="button" onClick={() => setOpen(true)}>
            <Upload aria-hidden="true" />
            {t.open}
          </Button>
        )}
      </div>

      {open && done ? (
        <div
          role="status"
          className="border-success/40 bg-success-bg mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 aria-hidden="true" className="text-success mt-0.5 size-5 shrink-0" />
            <div className="space-y-1">
              <p className="font-medium">{interpolate(t.doneTitle, { number: done.number, code: done.code })}</p>
              <p className="text-muted-foreground text-sm">{t.doneBody}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild>
              <Link href={drawingHref(done.drawingId)}>{t.openDrawing}</Link>
            </Button>
            <Button type="button" variant="outline" onClick={reset}>
              {t.another}
            </Button>
          </div>
        </div>
      ) : null}

      {open && !done ? (
        <form className="mt-4 grid gap-5" onSubmit={submit} data-no-draft>
          <fieldset className="grid gap-2" disabled={pending}>
            <legend className="mb-2 text-sm font-medium">1. {t.fileTitle}</legend>
            <label
              htmlFor="design-drawing-file"
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                const dropped = event.dataTransfer.files?.[0] ?? null;
                if (dropped && fileInput.current) fileInput.current.files = event.dataTransfer.files;
                chooseFile(dropped);
              }}
              className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-6 text-center transition-colors ${dropZoneLook}`}
            >
              {file ? (
                <>
                  <CheckCircle2 aria-hidden="true" className="text-success size-6" />
                  <span className="text-sm font-medium" dir="ltr">
                    {file.name}
                  </span>
                  <span className="text-muted-foreground text-xs">
                    {formatSize(file.size)} · {t.fileChange}
                  </span>
                </>
              ) : (
                <>
                  <FileUp aria-hidden="true" className="text-muted-foreground size-6" />
                  <span className="text-sm font-medium">{t.fileDrop}</span>
                  <span className="text-muted-foreground text-xs">{t.fileTypes}</span>
                </>
              )}
              <input
                ref={fileInput}
                id="design-drawing-file"
                name="file"
                type="file"
                accept=".dwg,.dxf,.pdf,application/pdf"
                className="sr-only"
                onChange={(event) => chooseFile(event.currentTarget.files?.[0] ?? null)}
              />
            </label>
          </fieldset>

          <fieldset className="grid gap-3 sm:grid-cols-2" disabled={pending}>
            <legend className="mb-2 text-sm font-medium">2. {t.detailsTitle}</legend>
            {filled && !registered ? (
              <p className="text-muted-foreground text-xs sm:col-span-2" role="status">
                {t.filledFromName}
              </p>
            ) : null}
            <label className="grid gap-1 text-sm" htmlFor="design-drawing-discipline">
              {copy.discipline}
              <select
                id="design-drawing-discipline"
                required
                disabled={registered}
                value={discipline}
                onChange={(event) => {
                  setDiscipline(event.target.value as Discipline | "");
                  edited();
                }}
                className={selectClass}
              >
                <option value="">{copy.chooseDiscipline}</option>
                {DISCIPLINE_KEYS.map((key) => (
                  <option key={key} value={key}>
                    {copy.disciplines[key]}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm" htmlFor="design-drawing-number">
              {copy.drawingNumber}
              <Input
                id="design-drawing-number"
                required
                maxLength={128}
                dir="ltr"
                disabled={registered}
                value={number}
                onChange={(event) => {
                  setNumber(event.target.value);
                  edited();
                }}
              />
            </label>
            {prefixWarning ? (
              <p className="border-warning/40 bg-warning-bg rounded-md border p-3 text-sm sm:col-span-2" role="status">
                {interpolate(copy.prefixWarning, { prefix })}
              </p>
            ) : null}
            <label className="grid gap-1 text-sm sm:col-span-2" htmlFor="design-drawing-title">
              {copy.drawingTitle}
              <Input
                id="design-drawing-title"
                required
                maxLength={255}
                dir="auto"
                disabled={registered}
                value={title}
                onChange={(event) => {
                  setTitle(event.target.value);
                  edited();
                }}
              />
            </label>
            <label className="grid gap-1 text-sm" htmlFor="design-drawing-type">
              {copy.drawingType}
              <select
                id="design-drawing-type"
                required
                disabled={registered}
                value={drawingType}
                onChange={(event) => {
                  setDrawingType(event.target.value);
                  edited();
                }}
                className={selectClass}
              >
                <option value="">{t.chooseType}</option>
                {DRAWING_TYPE_KEYS.map((key) => (
                  <option key={key} value={key}>
                    {t.drawingTypes[key]}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm" htmlFor="design-drawing-revision">
              {t.revisionCode}
              <Input
                id="design-drawing-revision"
                required
                maxLength={64}
                dir="ltr"
                disabled={reserved}
                value={revision}
                onChange={(event) => {
                  setRevision(event.target.value);
                  edited();
                }}
                aria-describedby="design-drawing-revision-hint"
              />
              <span id="design-drawing-revision-hint" className="text-muted-foreground text-xs">
                {t.revisionHint}
              </span>
            </label>
            <label className="grid gap-1 text-sm" htmlFor="design-drawing-scale">
              {copy.scale}
              <Input
                id="design-drawing-scale"
                maxLength={64}
                dir="ltr"
                placeholder="1:100"
                disabled={registered}
                value={scale}
                onChange={(event) => {
                  setScale(event.target.value);
                  edited();
                }}
              />
            </label>
            <details className="sm:col-span-2">
              <summary className="text-muted-foreground cursor-pointer text-sm">{t.moreDetails}</summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-sm" htmlFor="design-drawing-sheet-size">
                  {sheet.sheetSize}
                  <Input
                    id="design-drawing-sheet-size"
                    maxLength={32}
                    dir="ltr"
                    placeholder="A1"
                    disabled={registered}
                    value={sheetSize}
                    onChange={(event) => {
                      setSheetSize(event.target.value);
                      edited();
                    }}
                  />
                </label>
                <label className="grid gap-1 text-sm" htmlFor="design-drawing-projection">
                  {sheet.projection}
                  <select
                    id="design-drawing-projection"
                    disabled={registered}
                    value={projection}
                    onChange={(event) => {
                      setProjection(event.target.value);
                      edited();
                    }}
                    className={selectClass}
                  >
                    <option value="">{sheet.none}</option>
                    <option value="first-angle">{sheet.projections["first-angle"]}</option>
                    <option value="third-angle">{sheet.projections["third-angle"]}</option>
                  </select>
                </label>
              </div>
            </details>
          </fieldset>

          {registered && message ? (
            <div
              className="border-warning/40 bg-warning-bg flex flex-wrap items-center gap-3 rounded-md border p-3 text-sm"
              role="status"
            >
              <span>{interpolate(t.stoppedAfterRegister, { number: progress.drawingNumber ?? number })}</span>
              {progress.drawingId ? (
                <Link className="font-medium underline underline-offset-4" href={drawingHref(progress.drawingId)}>
                  {t.openToFinish}
                </Link>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={pending}>
              <Upload aria-hidden="true" />
              {submitLabel}
            </Button>
            {pending && stage ? (
              <p role="status" aria-live="polite" className="text-muted-foreground text-sm">
                {stage}
              </p>
            ) : null}
            {!pending && message ? (
              <p role="alert" className="text-destructive text-sm">
                {message}
              </p>
            ) : null}
            {!pending && !message && hasUnsavedChanges ? (
              <p role="status" className="text-muted-foreground text-sm">
                {copy.unsavedChanges}
              </p>
            ) : null}
          </div>
        </form>
      ) : null}
    </section>
  );
}
