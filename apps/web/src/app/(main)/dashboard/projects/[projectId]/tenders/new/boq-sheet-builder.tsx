"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { ChevronDown, CircleHelp, RotateCcw, Trash2 } from "lucide-react";

import { FileDropInput } from "@/components/file-drop-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  autoRef,
  type BoqColumns,
  type BoqLineKind,
  type BoqSheetContent,
  type BoqSheetLine,
  type BoqSheetSection,
  guessColumns,
  MAX_LINES,
  MAX_SECTIONS,
  newLine,
  newSection,
  newSheet,
  pastedRows,
  readDecimal,
  rowsToSections,
  sheetCounts,
  sheetForApi,
  sheetToXlsx,
  sheetWarnings,
  UNIT_SUGGESTIONS_BY_LOCALE,
} from "@/lib/boq-sheet.mjs";
import { columnLetter, readSpreadsheetPreview } from "@/lib/files/spreadsheet-preview.mjs";
import { boqLibraryCopy } from "@/lib/i18n/boq-library-copy";
import { type BoqSheetCopy, boqSheetCopy } from "@/lib/i18n/boq-sheet-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { interpolate } from "@/lib/i18n/dashboard-locale";
import { csrfToken } from "@/lib/onboarding-client";
import { unitLabel } from "@/lib/units/unit-label";

import {
  activeCategories,
  categoryTitle,
  LibraryPicker,
  SaveToLibrary,
  SectionPicker,
  sectionTitleFor,
  useWorkLibrary,
} from "./boq-library";

/**
 * Spec 358 part 1: the owner builds the BOQ sheet (مقايسة) right in the new-tender form. The sheet saves itself as
 * you type. "Use this sheet in the tender" writes it as an Excel file with empty rates into Project Documents (the
 * same BOQ file the tender has always taken) and records which file came from which sheet.
 */

type UploadResult = { ok: true; fileVersionId: string } | { ok: false; denied: boolean };
type SheetMeta = {
  id: string;
  title: string;
  currency: string;
  recordVersion: number;
  updatedAt: string;
  issuedFileVersionId: string | null;
  changedSinceIssued: boolean;
  lineCount: number;
  sectionCount: number;
};
type ApiResult = { ok: true; data: Record<string, unknown> } | { ok: false; status: number; code: string };
type SaveState = "idle" | "pending" | "saving" | "saved" | "failed" | "conflict" | "invalid";
type ImportState = {
  source: "file" | "paste";
  sheets: { name: string; rows: unknown[][] }[];
  sheetIndex: number;
  headerRow: number;
  columns: BoqColumns;
  mode: "append" | "replace" | "insert";
  insertAt?: { sectionId: string; lineId: string };
};

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const PASTE_MARKER = "\u0000pasted";
const NAV_COLUMNS = ["ref", "description", "unit", "quantity", "amount"] as const;

async function api(method: "GET" | "POST" | "PUT", path: string, body?: Record<string, unknown>): Promise<ApiResult> {
  const headers: Record<string, string> = {};
  if (method !== "GET") {
    const csrf = csrfToken();
    if (!csrf) return { ok: false, status: 0, code: "SESSION" };
    headers["Content-Type"] = "application/json";
    headers["X-CSRF-Token"] = csrf;
  }
  try {
    const response = await fetch(path, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const result = (await response.json().catch(() => ({}))) as {
      status?: string;
      data?: Record<string, unknown>;
      code?: string;
    };
    if (response.ok && result.status === "ok") return { ok: true, data: result.data ?? {} };
    return { ok: false, status: response.status, code: result.code ?? result.status ?? "FAILED" };
  } catch {
    return { ok: false, status: 0, code: "NETWORK" };
  }
}

function metaOf(raw: Record<string, unknown>): SheetMeta {
  return {
    id: String(raw.id),
    title: String(raw.title),
    currency: String(raw.currency),
    recordVersion: Number(raw.recordVersion),
    updatedAt: String(raw.updatedAt),
    issuedFileVersionId: typeof raw.issuedFileVersionId === "string" ? raw.issuedFileVersionId : null,
    changedSinceIssued: raw.changedSinceIssued === true,
    lineCount: Number(raw.lineCount ?? 0),
    sectionCount: Number(raw.sectionCount ?? 0),
  };
}

function contentOf(raw: Record<string, unknown>): BoqSheetContent {
  const sections = Array.isArray(raw.sections) ? (raw.sections as BoqSheetSection[]) : [];
  return { title: String(raw.title), currency: String(raw.currency), sections };
}

function safeFileName(title: string): string {
  return (title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "BOQ").slice(0, 120);
}

export function BoqSheetBuilder({
  projectId,
  locale,
  selectedFileVersionId,
  upload,
  onUse,
  standalone = false,
}: {
  projectId: string;
  locale: DashboardLocale;
  selectedFileVersionId: string;
  upload: (kind: "boq", file: File) => Promise<UploadResult>;
  onUse: (fileVersionId: string) => void;
  /** On the BOQ sheets page: the button saves the sheet as a BOQ file to choose in a tender later. */
  standalone?: boolean;
}) {
  const copy = boqSheetCopy[locale];
  const base = `/api/projects/${encodeURIComponent(projectId)}/boq-sheets`;
  const [list, setList] = useState<
    | { kind: "loading" }
    | { kind: "denied" }
    | { kind: "failed" }
    | { kind: "ready"; sheets: SheetMeta[]; deleted: (SheetMeta & { deletedAt: string })[] }
  >({
    kind: "loading",
  });
  const [open, setOpen] = useState<{ meta: SheetMeta | null; sheet: BoqSheetContent } | null>(null);

  const load = useCallback(async () => {
    setList({ kind: "loading" });
    const result = await api("GET", base);
    if (result.ok) {
      const sheets = Array.isArray(result.data.sheets)
        ? (result.data.sheets as Record<string, unknown>[]).map(metaOf)
        : [];
      const deleted = Array.isArray(result.data.deleted)
        ? (result.data.deleted as Record<string, unknown>[]).map((raw) => ({
            ...metaOf(raw),
            deletedAt: String(raw.deletedAt ?? ""),
          }))
        : [];
      setList({ kind: "ready", sheets, deleted });
      return;
    }
    setList(result.status === 404 || result.status === 403 ? { kind: "denied" } : { kind: "failed" });
  }, [base]);

  useEffect(() => {
    void load();
  }, [load]);

  const [showDeleted, setShowDeleted] = useState(false);
  const [listNote, setListNote] = useState<{ text: string; bad: boolean } | null>(null);

  // Owner request 18 Dec 2026: delete moves a sheet to "Recently deleted"; Restore brings it back as it was.
  async function setDeleted(sheet: SheetMeta, deleted: boolean) {
    if (deleted && !window.confirm(interpolate(copy.deleteConfirm, { title: sheet.title }))) return;
    const result = await api("POST", `${base}/${sheet.id}/${deleted ? "delete" : "restore"}`, {
      recordVersion: sheet.recordVersion,
    });
    setListNote(
      result.ok
        ? { text: interpolate(deleted ? copy.deletedNote : copy.restoredNote, { title: sheet.title }), bad: false }
        : { text: copy.deleteFailed, bad: true },
    );
    await load();
  }

  async function openSheet(id: string) {
    const result = await api("GET", `${base}/${id}`);
    if (!result.ok) {
      setList({ kind: "failed" });
      return;
    }
    const raw = result.data.sheet as Record<string, unknown>;
    setOpen({ meta: metaOf(raw), sheet: contentOf(raw) });
  }

  if (open) {
    return (
      <SheetEditor
        key={open.meta?.id ?? "new"}
        base={base}
        copy={copy}
        locale={locale}
        initialMeta={open.meta}
        initialSheet={open.sheet}
        selectedFileVersionId={selectedFileVersionId}
        upload={upload}
        onUse={onUse}
        standalone={standalone}
        onClose={() => {
          setOpen(null);
          void load();
        }}
      />
    );
  }

  if (list.kind === "loading") return <p className="text-muted-foreground text-sm">{copy.loading}</p>;
  if (list.kind === "denied") return <p className="rounded-md border border-dashed p-3 text-sm">{copy.notAllowed}</p>;
  if (list.kind === "failed") {
    return (
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span>{copy.loadFailed}</span>
        <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
          {copy.retry}
        </Button>
      </div>
    );
  }

  const when = (value: string) => {
    const date = new Date(value.includes("T") ? value : `${value.replace(" ", "T")}Z`);
    return Number.isFinite(date.getTime())
      ? date.toLocaleString(locale === "ar" ? "ar-EG" : "en-GB", {
          day: "numeric",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        })
      : value;
  };

  return (
    <div className="grid gap-3">
      {list.sheets.length > 0 ? (
        <>
          <p className="text-muted-foreground text-xs">{copy.yourSheets}</p>
          <ul className="grid gap-2">
            {list.sheets.map((sheet) => {
              const inTender =
                sheet.issuedFileVersionId !== null && sheet.issuedFileVersionId === selectedFileVersionId;
              return (
                <li
                  key={sheet.id}
                  className={`flex flex-wrap items-center gap-3 rounded-md border px-3 py-2 ${inTender ? "border-primary bg-primary/5" : ""}`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{sheet.title}</p>
                    <p className="text-muted-foreground text-xs">
                      {interpolate(copy.sections, { n: sheet.sectionCount })} ·{" "}
                      {interpolate(copy.lines, { n: sheet.lineCount })} ·{" "}
                      {interpolate(copy.updated, { when: when(sheet.updatedAt) })}
                      {inTender ? ` · ${copy.inThisTender}` : sheet.issuedFileVersionId ? ` · ${copy.usedBefore}` : ""}
                    </p>
                  </div>
                  <Button type="button" variant="outline" size="sm" onClick={() => void openSheet(sheet.id)}>
                    {copy.open}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-muted-foreground hover:text-destructive"
                    aria-label={interpolate(copy.deleteSheet, { title: sheet.title })}
                    title={copy.deleteSheetShort}
                    onClick={() => void setDeleted(sheet, true)}
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <p className="text-muted-foreground text-sm">{copy.noSheets}</p>
      )}
      <div>
        <Button type="button" onClick={() => setOpen({ meta: null, sheet: newSheet(copy.newTitle) })}>
          {copy.startNew}
        </Button>
      </div>
      {listNote ? (
        <p role="status" className={`text-sm ${listNote.bad ? "text-destructive" : "text-muted-foreground"}`}>
          {listNote.text}
        </p>
      ) : null}
      {list.deleted.length > 0 ? (
        <div className="border-t pt-3">
          <button
            type="button"
            aria-expanded={showDeleted}
            onClick={() => setShowDeleted((value) => !value)}
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-sm"
          >
            <Trash2 className="size-3.5" aria-hidden />
            {interpolate(copy.recentlyDeleted, { n: list.deleted.length })}
            <ChevronDown className={`size-3.5 transition-transform ${showDeleted ? "rotate-180" : ""}`} aria-hidden />
          </button>
          {showDeleted ? (
            <ul className="mt-2 grid gap-1.5">
              {list.deleted.map((sheet) => (
                <li
                  key={sheet.id}
                  className="bg-muted/40 flex flex-wrap items-center gap-3 rounded-md border border-dashed px-3 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-muted-foreground truncate text-sm font-medium">
                      <bdi>{sheet.title}</bdi>
                    </p>
                    <p className="text-muted-foreground text-xs">
                      {interpolate(copy.sections, { n: sheet.sectionCount })} ·{" "}
                      {interpolate(copy.lines, { n: sheet.lineCount })} ·{" "}
                      {interpolate(copy.deletedWhen, { when: when(sheet.deletedAt) })}
                    </p>
                  </div>
                  <Button type="button" variant="outline" size="sm" onClick={() => void setDeleted(sheet, false)}>
                    <RotateCcw className="size-3.5" aria-hidden />
                    {copy.restore}
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function SheetEditor({
  base,
  copy,
  locale,
  initialMeta,
  initialSheet,
  selectedFileVersionId,
  upload,
  onUse,
  standalone,
  onClose,
}: {
  base: string;
  copy: BoqSheetCopy;
  locale: DashboardLocale;
  initialMeta: SheetMeta | null;
  initialSheet: BoqSheetContent;
  selectedFileVersionId: string;
  upload: (kind: "boq", file: File) => Promise<UploadResult>;
  onUse: (fileVersionId: string) => void;
  standalone: boolean;
  onClose: () => void;
}) {
  const [sheet, setSheet] = useState<BoqSheetContent>(initialSheet);
  const [meta, setMeta] = useState<SheetMeta | null>(initialMeta);
  const [saveState, setSaveState] = useState<SaveState>(initialMeta ? "saved" : "idle");
  const [useStatus, setUseState] = useState<{ kind: "idle" | "busy" | "failed" | "denied" }>({ kind: "idle" });
  const [importing, setImporting] = useState<ImportState | null>(null);
  const [pendingFocus, setPendingFocus] = useState<{ lineId: string; column: string } | null>(null);
  // Spec 359 part 4: the company's work-items library.
  const [library, addToLibrary] = useWorkLibrary();
  const libraryWords = boqLibraryCopy[locale];
  const [picking, setPicking] = useState<string | null>(null);
  const [savingLine, setSavingLine] = useState<BoqSheetLine | null>(null);
  const [savingSub, setSavingSub] = useState("");
  const [libraryNote, setLibraryNote] = useState("");
  const categories = activeCategories(library);
  // Owner request 18 Dec 2026: which library category/subcategory each section came from (this visit only), so
  // "from library" and "save to library" open on it. Older sections are matched by their title.
  const [sectionSource, setSectionSource] = useState<Record<string, { categoryId: string; subcategoryId: string }>>({});
  const [sectionPickerOpen, setSectionPickerOpen] = useState(false);
  const sourceOf = (section: BoqSheetSection) => {
    const known = sectionSource[section.id];
    if (known) return known;
    for (const category of categories) {
      if (sectionTitleFor(locale, category, null) === section.title.trim())
        return { categoryId: category.id, subcategoryId: "" };
      for (const sub of category.subcategories) {
        if (sub.active && sectionTitleFor(locale, category, sub) === section.title.trim())
          return { categoryId: category.id, subcategoryId: sub.id };
      }
    }
    return { categoryId: "", subcategoryId: "" };
  };
  const pickingSection = picking ? sheet.sections.find((one) => one.id === picking) : undefined;
  const pickingSource = pickingSection ? sourceOf(pickingSection) : { categoryId: "", subcategoryId: "" };
  const libraryLine = (line: BoqSheetLine) =>
    library.status === "ready" &&
    library.items.some(
      (item) =>
        unitLabel(item.unit, "en") === unitLabel(line.unit, "en") &&
        [item.description, item.descriptionAr, item.descriptionEn].some(
          (text) => (text ?? "").trim() === line.description.trim(),
        ),
    );
  const sheetRef = useRef(sheet);
  const metaRef = useRef(meta);
  const dirtyRef = useRef(false);
  const savingRef = useRef<Promise<SheetMeta | null> | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: schedule only touches refs
  const saveNow = useCallback(async (): Promise<SheetMeta | null> => {
    if (timerRef.current) clearTimeout(timerRef.current);
    // Loop: while this call waited, another waiter (the autosave timer) may have started a newer save.
    // Returning before that one ends would hand back an out-of-date record version.
    while (savingRef.current !== null) await savingRef.current;
    if (!dirtyRef.current && metaRef.current) return metaRef.current;
    const run = (async () => {
      dirtyRef.current = false;
      setSaveState("saving");
      const current = metaRef.current;
      const body = { sheet: sheetForApi(sheetRef.current), recordVersion: current?.recordVersion ?? 0 };
      const result = current ? await api("PUT", `${base}/${current.id}`, body) : await api("POST", base, body);
      if (result.ok) {
        const next = metaOf(result.data.sheet as Record<string, unknown>);
        metaRef.current = next;
        setMeta(next);
        setSaveState(dirtyRef.current ? "pending" : "saved");
        return next;
      }
      dirtyRef.current = true;
      setSaveState(
        result.code === "VERSION_CONFLICT" ? "conflict" : result.code === "VALIDATION_FAILED" ? "invalid" : "failed",
      );
      return null;
    })();
    savingRef.current = run;
    const saved = await run;
    savingRef.current = null;
    if (saved && dirtyRef.current) schedule();
    return saved;
  }, [base]);

  function schedule() {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => void saveNow(), 1200);
  }

  function change(updater: (current: BoqSheetContent) => BoqSheetContent) {
    const next = updater(sheetRef.current);
    sheetRef.current = next;
    setSheet(next);
    dirtyRef.current = true;
    setSaveState((state) => (state === "conflict" ? state : "pending"));
    schedule();
  }

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (dirtyRef.current) void saveNow();
    },
    [saveNow],
  );

  useEffect(() => {
    if (!pendingFocus) return;
    const target = gridRef.current?.querySelector<HTMLElement>(
      `[data-line="${pendingFocus.lineId}"][data-col="${pendingFocus.column}"]`,
    );
    target?.focus();
    setPendingFocus(null);
  }, [pendingFocus]);

  const warnings = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const warning of sheetWarnings(sheet))
      map.set(warning.lineId, [...(map.get(warning.lineId) ?? []), copy.warnings[warning.kind]]);
    return map;
  }, [sheet, copy]);
  const counts = useMemo(() => sheetCounts(sheet), [sheet]);
  const money = (minor: bigint) => {
    const whole = Number(minor / 100n) + Number(minor % 100n) / 100;
    try {
      return new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB", {
        style: "currency",
        currency: sheet.currency,
      }).format(whole);
    } catch {
      return `${whole} ${sheet.currency}`;
    }
  };

  // On the BOQ sheets page "in use" means saved as a BOQ file; in the tender form it means this tender's BOQ.
  const inTender =
    meta?.issuedFileVersionId != null && (standalone || meta.issuedFileVersionId === selectedFileVersionId);
  const changedSinceUse =
    inTender && (meta?.changedSinceIssued === true || saveState === "pending" || saveState === "saving");

  function updateLine(sectionId: string, lineId: string, patch: Partial<BoqSheetLine>) {
    change((current) => ({
      ...current,
      sections: current.sections.map((section) =>
        section.id !== sectionId
          ? section
          : { ...section, lines: section.lines.map((line) => (line.id === lineId ? { ...line, ...patch } : line)) },
      ),
    }));
  }

  function addLine(sectionId: string, afterLineId?: string, focusColumn = "description") {
    if (counts.lines >= MAX_LINES) return;
    let created: BoqSheetLine | null = null;
    change((current) => ({
      ...current,
      sections: current.sections.map((section, sectionIndex) => {
        if (section.id !== sectionId) return section;
        const at = afterLineId ? section.lines.findIndex((line) => line.id === afterLineId) + 1 : section.lines.length;
        const previousUnit = section.lines[at - 1]?.unit ?? "";
        created = newLine({ ref: autoRef(sectionIndex, at), unit: previousUnit });
        return { ...section, lines: [...section.lines.slice(0, at), created, ...section.lines.slice(at)] };
      }),
    }));
    if (created) setPendingFocus({ lineId: (created as BoqSheetLine).id, column: focusColumn });
  }

  function removeLine(sectionId: string, lineId: string) {
    change((current) => ({
      ...current,
      sections: current.sections.map((section) =>
        section.id !== sectionId ? section : { ...section, lines: section.lines.filter((line) => line.id !== lineId) },
      ),
    }));
  }

  function addSection() {
    if (sheet.sections.length >= MAX_SECTIONS) return;
    const section = newSection(copy.newSectionTitle, [newLine({ ref: autoRef(sheet.sections.length, 0) })]);
    change((current) => ({ ...current, sections: [...current.sections, section] }));
    setPendingFocus({ lineId: `section-${section.id}`, column: "title" });
  }

  /** Library items become plain lines at the end of the section (numbered on), quantity left empty. */
  function addFromLibrary(sectionId: string, picked: { description: string; unit: string }[]) {
    change((current) => {
      let room = MAX_LINES - sheetCounts(current).lines;
      return {
        ...current,
        sections: current.sections.map((section, sectionIndex) => {
          if (section.id !== sectionId) return section;
          // A section that is still blank (like a new one) is filled; otherwise the picked lines go at the end.
          const blank = section.lines.every((line) => !line.description.trim() && !line.quantity && !line.amount);
          const kept = blank ? [] : section.lines;
          room += section.lines.length - kept.length;
          const added = picked
            .slice(0, Math.max(0, room))
            .map((item, index) => newLine({ ref: autoRef(sectionIndex, kept.length + index), ...item }));
          return { ...section, lines: [...kept, ...added] };
        }),
      };
    });
    setPicking(null);
  }

  function addSectionFromLibrary(
    choices: { categoryId: string; subcategoryId: string; lines: { description: string; unit: string }[] }[],
  ) {
    const made: { section: BoqSheetSection; categoryId: string; subcategoryId: string }[] = [];
    let index = sheet.sections.length;
    let room = Math.max(1, MAX_LINES - counts.lines);
    for (const choice of choices) {
      const category = categories.find((item) => item.id === choice.categoryId);
      if (!category || index >= MAX_SECTIONS || room <= 0) continue;
      const sub = category.subcategories.find((one) => one.id === choice.subcategoryId) ?? null;
      const at = index;
      const lines = choice.lines.length
        ? choice.lines.slice(0, room).map((line, n) => newLine({ ref: autoRef(at, n), ...line }))
        : [newLine({ ref: autoRef(at, 0) })];
      room -= lines.length;
      made.push({
        section: newSection(sectionTitleFor(locale, category, sub) || copy.newSectionTitle, lines),
        categoryId: choice.categoryId,
        subcategoryId: sub?.id ?? "",
      });
      index++;
    }
    if (made.length === 0) return;
    change((current) => ({ ...current, sections: [...current.sections, ...made.map((one) => one.section)] }));
    setSectionSource((current) => {
      const next = { ...current };
      for (const one of made) next[one.section.id] = { categoryId: one.categoryId, subcategoryId: one.subcategoryId };
      return next;
    });
    setSectionPickerOpen(false);
  }

  function removeSection(section: BoqSheetSection) {
    if (
      section.lines.length > 0 &&
      !window.confirm(interpolate(copy.removeSectionConfirm, { n: section.lines.length }))
    )
      return;
    change((current) => ({ ...current, sections: current.sections.filter((item) => item.id !== section.id) }));
  }

  function renumber() {
    change((current) => ({
      ...current,
      sections: current.sections.map((section, sectionIndex) => ({
        ...section,
        lines: section.lines.map((line, lineIndex) => ({ ...line, ref: autoRef(sectionIndex, lineIndex) })),
      })),
    }));
  }

  function xlsxFile(): File {
    const bytes = sheetToXlsx(sheetForApi(sheetRef.current), copy.xlsx, locale === "ar");
    return new File([bytes as BlobPart], `${safeFileName(sheetRef.current.title)}.xlsx`, { type: XLSX_TYPE });
  }

  function download() {
    const file = xlsxFile();
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  async function issueToTender() {
    setUseState({ kind: "busy" });
    const saved = await saveNow();
    if (!saved) {
      setUseState({ kind: "failed" });
      return;
    }
    const uploaded = await upload("boq", xlsxFile());
    if (!uploaded.ok) {
      setUseState({ kind: uploaded.denied ? "denied" : "failed" });
      return;
    }
    const issued = await api("POST", `${base}/${saved.id}/issue`, {
      fileVersionId: uploaded.fileVersionId,
      recordVersion: saved.recordVersion,
    });
    if (!issued.ok) {
      setUseState({ kind: "failed" });
      return;
    }
    const next = metaOf(issued.data.sheet as Record<string, unknown>);
    metaRef.current = next;
    setMeta(next);
    onUse(uploaded.fileVersionId);
    setUseState({ kind: "idle" });
  }

  /** Enter / arrow keys move to the same column on the next or previous line, like Excel. */
  function onCellKey(event: React.KeyboardEvent<HTMLElement>, sectionId: string, lineId: string, column: string) {
    const down =
      (event.key === "Enter" && !event.shiftKey) ||
      (event.key === "ArrowDown" && event.currentTarget.tagName === "INPUT");
    const up = event.key === "ArrowUp" && event.currentTarget.tagName === "INPUT";
    if (!down && !up) return;
    event.preventDefault();
    const cells = Array.from(
      gridRef.current?.querySelectorAll<HTMLElement>(`[data-col="${column}"][data-line]`) ?? [],
    ).filter((cell) => !cell.dataset.line?.startsWith("section-"));
    const index = cells.indexOf(event.currentTarget);
    const target = cells[index + (down ? 1 : -1)];
    if (target) target.focus();
    else if (down) addLine(sectionId, lineId, column);
  }

  function onCellPaste(event: React.ClipboardEvent<HTMLElement>, sectionId: string, lineId: string) {
    const text = event.clipboardData.getData("text/plain");
    if (!text.includes("\t") && !text.replace(/\r?\n$/, "").includes("\n")) return;
    event.preventDefault();
    const rows = pastedRows(text);
    const guess = guessColumns(rows);
    setImporting({
      source: "paste",
      sheets: [{ name: "", rows }],
      sheetIndex: 0,
      headerRow: guess.headerRow,
      columns: guess.columns,
      mode: "insert",
      insertAt: { sectionId, lineId },
    });
  }

  function applyImport(result: { sections: BoqSheetSection[] }, state: ImportState) {
    change((current) => {
      const room = MAX_LINES - (state.mode === "replace" ? 0 : sheetCounts(current).lines);
      let left = Math.max(0, room);
      const trimmed = result.sections
        .map((section) => {
          const lines = section.lines.slice(0, left);
          left -= lines.length;
          return { ...section, lines };
        })
        .filter((section) => section.lines.length > 0);
      if (state.mode === "replace") return { ...current, sections: trimmed.slice(0, MAX_SECTIONS) };
      if (state.mode === "append" || !state.insertAt) {
        return {
          ...current,
          sections: [
            ...current.sections,
            ...trimmed.map((section) => ({
              ...section,
              title: section.title === PASTE_MARKER ? copy.importedSection : section.title,
            })),
          ].slice(0, MAX_SECTIONS),
        };
      }
      const { sectionId, lineId } = state.insertAt;
      const targetIndex = current.sections.findIndex((section) => section.id === sectionId);
      if (targetIndex < 0) return current;
      const [lead, ...others] =
        trimmed[0]?.title === PASTE_MARKER ? trimmed : [{ id: "", title: PASTE_MARKER, lines: [] }, ...trimmed];
      const target = current.sections[targetIndex];
      const at = target.lines.findIndex((line) => line.id === lineId);
      const replaceEmpty = at >= 0 && !target.lines[at].description.trim() && target.lines[at].quantity === null;
      const lines = replaceEmpty
        ? [...target.lines.slice(0, at), ...lead.lines, ...target.lines.slice(at + 1)]
        : [...target.lines.slice(0, at + 1), ...lead.lines, ...target.lines.slice(at + 1)];
      const sections = [...current.sections];
      sections.splice(targetIndex, 1, { ...target, lines }, ...others);
      return { ...current, sections: sections.slice(0, MAX_SECTIONS) };
    });
    setImporting(null);
  }

  const status =
    saveState === "saving" || saveState === "pending"
      ? copy.saving
      : saveState === "saved"
        ? copy.saved
        : saveState === "failed"
          ? copy.saveFailed
          : saveState === "conflict"
            ? copy.saveConflict
            : saveState === "invalid"
              ? copy.saveInvalid
              : "";
  const warningCount = warnings.size;

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          {locale === "ar" ? "→" : "←"} {copy.backToList}
        </Button>
        <div className="grid min-w-56 flex-1 gap-1 text-sm">
          <label htmlFor="boq-sheet-title" className="text-muted-foreground text-xs">
            {copy.title}
          </label>
          <Input
            id="boq-sheet-title"
            value={sheet.title}
            maxLength={200}
            onChange={(event) => change((current) => ({ ...current, title: event.target.value }))}
          />
        </div>
        <label className="grid gap-1 text-sm">
          <span className="text-muted-foreground text-xs">{copy.currency}</span>
          <select
            className="border-input bg-background h-9 rounded-md border px-2 text-sm"
            value={sheet.currency}
            onChange={(event) => change((current) => ({ ...current, currency: event.target.value }))}
          >
            {["EGP", "USD", "EUR", "SAR", "AED"].map((code) => (
              <option key={code}>{code}</option>
            ))}
          </select>
        </label>
        <span
          role="status"
          className={`text-xs ${saveState === "failed" || saveState === "conflict" || saveState === "invalid" ? "text-destructive" : "text-muted-foreground"}`}
        >
          {status}
          {saveState === "failed" ? (
            <Button type="button" variant="link" size="sm" onClick={() => void saveNow()}>
              {copy.retry}
            </Button>
          ) : null}
        </span>
      </div>

      {library.status === "ready" ? (
        // Owner request 18 Dec 2026: say where the work-items library is and how to use it in this sheet.
        <div className="bg-muted/40 flex flex-wrap items-center gap-3 rounded-md border px-3 py-2 text-sm">
          <div className="min-w-0 flex-1">
            <p className="font-medium">{interpolate(libraryWords.libraryTitle, { n: library.items.length })}</p>
            <p className="text-muted-foreground text-xs">{libraryWords.libraryHowTo}</p>
          </div>
          <Button asChild variant="outline" size="sm">
            <a href="/dashboard/company/rates" target="_blank" rel="noopener">
              {libraryWords.openLibrary}
            </a>
          </Button>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            setImporting({
              source: "file",
              sheets: [],
              sheetIndex: 0,
              headerRow: -1,
              columns: { ref: -1, description: -1, unit: -1, quantity: -1 },
              mode: sheet.sections.length ? "append" : "replace",
            })
          }
        >
          {copy.importExcel}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={addSection}
          disabled={sheet.sections.length >= MAX_SECTIONS}
        >
          + {copy.addSection}
        </Button>
        {categories.length > 0 && library.status === "ready" ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={sheet.sections.length >= MAX_SECTIONS}
            onClick={() => setSectionPickerOpen(true)}
          >
            {libraryWords.pickCategory}
          </Button>
        ) : null}
        <Button type="button" variant="outline" size="sm" onClick={renumber} disabled={counts.lines === 0}>
          {copy.renumber}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={download} disabled={counts.lines === 0}>
          {copy.download}
        </Button>
        <span className="text-muted-foreground text-xs">
          {interpolate(copy.sections, { n: counts.sections })} · {interpolate(copy.lines, { n: counts.lines })}
          {counts.provisionalMinor > 0n
            ? ` · ${interpolate(copy.provisionalTotal, { amount: money(counts.provisionalMinor) })}`
            : ""}
          {warningCount > 0 ? ` · ${interpolate(copy.warningsSummary, { n: warningCount })}` : ""}
        </span>
      </div>

      {sheet.sections.length === 0 ? (
        <p className="rounded-md border border-dashed p-4 text-sm">{copy.emptySheet}</p>
      ) : (
        <p className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="border-input bg-background inline-block h-4 w-8 rounded-md border" />
            {copy.legendType}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden
              className="bg-muted text-muted-foreground inline-flex h-4 w-8 items-center justify-center rounded-md text-[10px]"
            >
              —
            </span>
            {copy.legendNotNeeded}
          </span>
        </p>
      )}
      {sheet.sections.length === 0 ? null : (
        <div ref={gridRef} className="max-h-[70vh] overflow-auto rounded-md border">
          <table className="w-full min-w-[760px] border-collapse text-sm">
            <thead className="bg-muted sticky top-0 z-10">
              <tr>
                {[copy.no, copy.description, copy.unit, copy.quantity, copy.kind, copy.amount, ""].map(
                  (label, index) => (
                    <th
                      key={`${label}-${index}`}
                      className={`px-2 py-2 text-start text-xs font-semibold ${index === 3 || index === 5 ? "text-end" : ""}`}
                    >
                      {index === 4 ? <KindHeader copy={copy} /> : label}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            {sheet.sections.map((section) => (
              <tbody key={section.id}>
                <tr className="bg-muted/60">
                  <td colSpan={6} className="px-2 py-1.5">
                    <input
                      aria-label={copy.sectionTitle}
                      data-line={`section-${section.id}`}
                      data-col="title"
                      list="boq-standard-sections"
                      value={section.title}
                      maxLength={200}
                      onChange={(event) =>
                        change((current) => ({
                          ...current,
                          sections: current.sections.map((item) =>
                            item.id === section.id ? { ...item, title: event.target.value } : item,
                          ),
                        }))
                      }
                      placeholder={copy.sectionTitle}
                      className="border-input bg-background placeholder:text-muted-foreground/60 hover:border-ring/60 focus:border-ring focus:ring-ring/30 w-full rounded-md border px-2 py-1 font-semibold outline-none focus:ring-2"
                    />
                  </td>
                  <td className="px-1 text-end">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={copy.removeSection}
                      title={copy.removeSection}
                      onClick={() => removeSection(section)}
                    >
                      ×
                    </Button>
                  </td>
                </tr>
                {section.lines.map((line) => (
                  <LineRow
                    key={line.id}
                    line={line}
                    copy={copy}
                    warnings={warnings.get(line.id)}
                    onChange={(patch) => updateLine(section.id, line.id, patch)}
                    onRemove={() => removeLine(section.id, line.id)}
                    onKey={(event, column) => onCellKey(event, section.id, line.id, column)}
                    onPaste={(event) => onCellPaste(event, section.id, line.id)}
                    saveToLibrary={
                      library.status === "ready" &&
                      library.canEdit &&
                      line.description.trim() &&
                      line.unit.trim() &&
                      !libraryLine(line)
                        ? {
                            label: libraryWords.saveToLibrary,
                            onClick: () => {
                              setSavingSub(sourceOf(section).subcategoryId);
                              setSavingLine(line);
                            },
                          }
                        : undefined
                    }
                  />
                ))}
                <tr>
                  <td colSpan={7} className="px-2 py-1.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => addLine(section.id)}
                      disabled={counts.lines >= MAX_LINES}
                    >
                      + {copy.addLine}
                    </Button>
                    {library.status === "ready" ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setPicking(section.id)}
                        disabled={counts.lines >= MAX_LINES}
                      >
                        + {libraryWords.fromLibrary}
                      </Button>
                    ) : null}
                    <span className="text-muted-foreground ms-2 text-xs">
                      {interpolate(copy.lineCount, { n: section.lines.length })}
                    </span>
                  </td>
                </tr>
              </tbody>
            ))}
          </table>
          <datalist id="boq-standard-sections">
            {(categories.length > 0 ? categories.map(categoryTitle) : copy.standardSections).map((title) => (
              <option key={title} value={title} />
            ))}
          </datalist>
          <datalist id="boq-units">
            {UNIT_SUGGESTIONS_BY_LOCALE[locale].map((unit) => (
              <option key={unit} value={unit} />
            ))}
          </datalist>
        </div>
      )}
      <p className="text-muted-foreground text-xs">{copy.pasteHint}</p>

      <div className="grid gap-2 rounded-md border p-3">
        {inTender && !changedSinceUse ? (
          <p className="text-sm font-medium">✓ {standalone ? copy.savedAsFile : copy.usedInTender}</p>
        ) : null}
        {changedSinceUse ? (
          <p className="text-sm text-amber-700 dark:text-amber-400">
            {standalone ? copy.changedSinceSave : copy.changedSinceUse}
          </p>
        ) : null}
        {useStatus.kind === "failed" ? <p className="text-destructive text-sm">{copy.useFailed}</p> : null}
        {useStatus.kind === "denied" ? <p className="text-destructive text-sm">{copy.useDenied}</p> : null}
        {!inTender || changedSinceUse ? (
          <div>
            <Button
              type="button"
              onClick={() => void issueToTender()}
              disabled={useStatus.kind === "busy" || counts.lines === 0 || saveState === "conflict"}
            >
              {useStatus.kind === "busy"
                ? standalone
                  ? copy.savingAsFile
                  : copy.usingInTender
                : standalone
                  ? copy.saveAsFile
                  : copy.useInTender}
            </Button>
          </div>
        ) : null}
      </div>

      {libraryNote ? (
        <p role="status" className="text-sm">
          ✓ {libraryNote}
        </p>
      ) : null}
      {picking && library.status === "ready" ? (
        <LibraryPicker
          locale={locale}
          library={library}
          room={MAX_LINES - counts.lines + 1}
          initialCategoryId={pickingSource.categoryId}
          initialSubcategoryId={pickingSource.subcategoryId}
          onAdd={(picked) => addFromLibrary(picking, picked)}
          onClose={() => setPicking(null)}
        />
      ) : null}
      {sectionPickerOpen && library.status === "ready" ? (
        <SectionPicker
          locale={locale}
          library={library}
          room={Math.max(1, MAX_LINES - counts.lines)}
          onAdd={addSectionFromLibrary}
          onClose={() => setSectionPickerOpen(false)}
        />
      ) : null}
      {savingLine && library.status === "ready" ? (
        <SaveToLibrary
          locale={locale}
          library={library}
          line={savingLine}
          initialSubcategoryId={savingSub}
          onSaved={(item) => {
            addToLibrary(item);
            setSavingLine(null);
            setLibraryNote(interpolate(libraryWords.savedLine, { code: item.code }));
          }}
          onClose={() => setSavingLine(null)}
        />
      ) : null}
      {importing ? (
        <ImportDialog
          state={importing}
          copy={copy}
          locale={locale}
          onChange={setImporting}
          onCancel={() => setImporting(null)}
          onApply={(result) => applyImport(result, importing)}
          hasLines={counts.lines > 0}
        />
      ) : null}
    </div>
  );
}

function LineRow({
  line,
  copy,
  warnings,
  onChange,
  onRemove,
  onKey,
  onPaste,
  saveToLibrary,
}: {
  line: BoqSheetLine;
  copy: BoqSheetCopy;
  warnings: string[] | undefined;
  onChange: (patch: Partial<BoqSheetLine>) => void;
  onRemove: () => void;
  onKey: (event: React.KeyboardEvent<HTMLElement>, column: string) => void;
  onPaste: (event: React.ClipboardEvent<HTMLElement>) => void;
  saveToLibrary?: { label: string; onClick: () => void };
}) {
  // Owner request 18 Dec 2026: a cell you can type in looks like a box (white, thin border, hint text); a cell that
  // is worked out or not needed is a grey dash with a tooltip.
  const cell =
    "w-full rounded-md border border-input bg-background px-2 py-1 outline-none transition-colors placeholder:text-muted-foreground/60 hover:border-ring/60 focus:border-ring focus:ring-2 focus:ring-ring/30";
  const notNeeded = "bg-muted/50 text-muted-foreground block cursor-default rounded-md px-2 py-1 text-center";
  return (
    <tr className="group border-t align-top">
      <td className="w-20 px-1 py-1">
        <input
          aria-label={copy.no}
          data-line={line.id}
          data-col="ref"
          value={line.ref}
          maxLength={20}
          dir="ltr"
          placeholder="1.01"
          onChange={(event) => onChange({ ref: event.target.value })}
          onKeyDown={(event) => onKey(event, "ref")}
          onPaste={onPaste}
          className={cell}
        />
      </td>
      <td className="min-w-72 px-1 py-1">
        <textarea
          aria-label={copy.description}
          data-line={line.id}
          data-col="description"
          value={line.description}
          maxLength={2000}
          rows={1}
          dir="auto"
          placeholder={copy.typeDescription}
          onChange={(event) => onChange({ description: event.target.value })}
          onKeyDown={(event) => onKey(event, "description")}
          onPaste={onPaste}
          className={`${cell} block resize-none [field-sizing:content]`}
        />
        {warnings ? <p className="px-1.5 text-xs text-amber-700 dark:text-amber-400">{warnings.join(" · ")}</p> : null}
        {saveToLibrary ? (
          <button
            type="button"
            onClick={saveToLibrary.onClick}
            className="text-primary/80 hover:text-primary px-1.5 text-xs underline-offset-2 hover:underline"
          >
            + {saveToLibrary.label}
          </button>
        ) : null}
      </td>
      <td className="w-24 px-1 py-1">
        <input
          aria-label={copy.unit}
          data-line={line.id}
          data-col="unit"
          list="boq-units"
          value={line.unit}
          maxLength={20}
          placeholder={copy.unitHint}
          onChange={(event) => onChange({ unit: event.target.value })}
          onKeyDown={(event) => onKey(event, "unit")}
          onPaste={onPaste}
          className={cell}
        />
      </td>
      <td className="w-32 px-1 py-1">
        {line.kind === "rateOnly" ? (
          <span className={notNeeded} title={copy.noQuantityHere}>
            —
          </span>
        ) : (
          <NumberCell
            label={copy.quantity}
            lineId={line.id}
            column="quantity"
            value={line.quantity}
            places={3}
            onCommit={(quantity) => onChange({ quantity })}
            onKey={onKey}
            onPaste={onPaste}
            className={cell}
          />
        )}
      </td>
      <td className="w-36 px-1 py-1">
        <select
          aria-label={copy.kind}
          value={line.kind}
          onChange={(event) => onChange({ kind: event.target.value as BoqLineKind })}
          className="border-input bg-background focus:border-ring focus:ring-ring/30 w-full rounded-md border px-1 py-1 text-xs outline-none focus:ring-2"
        >
          {(["item", "provisional", "rateOnly"] as const).map((kind) => (
            <option key={kind} value={kind}>
              {copy.kinds[kind]}
            </option>
          ))}
        </select>
      </td>
      <td className="w-36 px-1 py-1">
        {line.kind === "provisional" ? (
          <NumberCell
            label={copy.amount}
            lineId={line.id}
            column="amount"
            value={line.amount}
            places={2}
            onCommit={(amount) => onChange({ amount })}
            onKey={onKey}
            onPaste={onPaste}
            className={cell}
          />
        ) : (
          <span className={notNeeded} title={copy.noAmountHere}>
            —
          </span>
        )}
      </td>
      <td className="w-10 px-1 py-1 text-end">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label={copy.removeLine}
          title={copy.removeLine}
          onClick={onRemove}
        >
          ×
        </Button>
      </td>
    </tr>
  );
}

/** A number typed freely ("1,250.5", "١٢٥٠"); it is kept only when it reads as a number. */
function NumberCell({
  label,
  lineId,
  column,
  value,
  places,
  onCommit,
  onKey,
  onPaste,
  className,
}: {
  label: string;
  lineId: string;
  column: string;
  value: string | null;
  places: number;
  onCommit: (value: string | null) => void;
  onKey: (event: React.KeyboardEvent<HTMLElement>, column: string) => void;
  onPaste: (event: React.ClipboardEvent<HTMLElement>) => void;
  className: string;
}) {
  const [text, setText] = useState(value ?? "");
  const [bad, setBad] = useState(false);
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) {
      setText(value ?? "");
      setBad(false);
    }
  }, [value]);
  return (
    <input
      aria-label={label}
      aria-invalid={bad || undefined}
      data-line={lineId}
      data-col={column}
      inputMode="decimal"
      dir="ltr"
      value={text}
      onFocus={() => {
        focused.current = true;
      }}
      onChange={(event) => {
        setText(event.target.value);
        const read = readDecimal(event.target.value, places);
        setBad(read === false);
        if (read !== false) onCommit(read);
      }}
      onBlur={() => {
        focused.current = false;
        const read = readDecimal(text, places);
        if (read !== false) setText(read ?? "");
      }}
      onKeyDown={(event) => onKey(event, column)}
      onPaste={onPaste}
      className={`${className} text-end tabular-nums ${bad ? "ring-destructive ring-2" : ""}`}
    />
  );
}

function ImportDialog({
  state,
  copy,
  locale,
  onChange,
  onCancel,
  onApply,
  hasLines,
}: {
  state: ImportState;
  copy: BoqSheetCopy;
  locale: DashboardLocale;
  onChange: (state: ImportState) => void;
  onCancel: () => void;
  onApply: (result: { sections: BoqSheetSection[] }) => void;
  hasLines: boolean;
}) {
  const [reading, setReading] = useState<"idle" | "reading" | "xls" | "unreadable">("idle");
  const dialogRef = useRef<HTMLDivElement>(null);
  const rows = state.sheets[state.sheetIndex]?.rows ?? [];
  const width = Math.min(50, Math.max(0, ...rows.slice(0, 200).map((row) => row.length)));
  const fallback = state.source === "paste" && state.mode === "insert" ? PASTE_MARKER : copy.importedSection;
  const result = useMemo(
    () =>
      rows.length && state.columns.description >= 0
        ? rowsToSections(rows, state.columns, state.headerRow + 1, fallback)
        : null,
    [rows, state.columns, state.headerRow, fallback],
  );
  const unreadable = result?.skipped.filter((item) => item.reason === "quantity-unreadable") ?? [];
  const leftOut = (result?.skipped.length ?? 0) - unreadable.length;

  useEffect(() => {
    dialogRef.current?.querySelector<HTMLElement>("input,select,button")?.focus();
  }, []);

  async function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setReading("reading");
    const read = await readSpreadsheetPreview(await file.arrayBuffer());
    if (read.status !== "ready") {
      setReading(read.reason === "xls" ? "xls" : "unreadable");
      return;
    }
    const sheets = read.sheets.map((sheet) => ({ name: sheet.name, rows: sheet.rows as unknown[][] }));
    // Start on the sheet that looks most like a BOQ: named like one, else the first with clear headings, else the first.
    const named = sheets.findIndex((sheet) => /مقايس|مقايسة|boq|bill of quantit/i.test(sheet.name));
    const headed = sheets.findIndex((sheet) => {
      const found = guessColumns(sheet.rows);
      return found.headerRow >= 0 && found.columns.description >= 0 && found.columns.quantity >= 0;
    });
    const sheetIndex = named >= 0 ? named : Math.max(headed, 0);
    const guess = guessColumns(sheets[sheetIndex].rows);
    setReading("idle");
    onChange({ ...state, sheets, sheetIndex, headerRow: guess.headerRow, columns: guess.columns });
  }

  function pickSheet(index: number) {
    const guess = guessColumns(state.sheets[index].rows);
    onChange({ ...state, sheetIndex: index, headerRow: guess.headerRow, columns: guess.columns });
  }

  const columnLabel = (index: number) => {
    const header = state.headerRow >= 0 ? rows[state.headerRow]?.[index] : null;
    const sample =
      header ??
      rows.find(
        (row, rowIndex) => rowIndex > state.headerRow && row[index] != null && String(row[index]).trim() !== "",
      )?.[index];
    const text = sample == null ? "" : String(sample).replace(/\s+/g, " ").trim().slice(0, 24);
    return `${columnLetter(index)}${text ? ` — ${text}` : ""}`;
  };
  const preview = result?.sections.slice(0, 4) ?? [];

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" role="presentation">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="boq-import-title"
        onKeyDown={(event) => {
          if (event.key === "Escape") onCancel();
        }}
        className="bg-background grid max-h-[90vh] w-full max-w-3xl gap-4 overflow-auto rounded-xl border p-5 shadow-xl"
        dir={locale === "ar" ? "rtl" : "ltr"}
      >
        <div>
          <h3 id="boq-import-title" className="text-base font-semibold">
            {state.source === "paste" ? copy.pasteTitle : copy.importTitle}
          </h3>
          {state.source === "file" ? <p className="text-muted-foreground text-sm">{copy.importFileHelp}</p> : null}
        </div>

        {state.source === "file" ? (
          <div className="grid gap-1 text-sm">
            <span className="text-muted-foreground text-xs">{copy.chooseFile}</span>
            {/* The app's one upload box (owner request 18 Dec 2026): drop the Excel file here or click to browse. */}
            <FileDropInput
              aria-label={copy.chooseFile}
              accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
              onChange={onFile}
            />
          </div>
        ) : null}
        {reading === "reading" ? <p className="text-muted-foreground text-sm">{copy.reading}</p> : null}
        {reading === "xls" ? <p className="text-sm text-amber-700 dark:text-amber-400">{copy.oldExcel}</p> : null}
        {reading === "unreadable" ? <p className="text-destructive text-sm">{copy.notReadable}</p> : null}

        {rows.length > 0 ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              {state.sheets.length > 1 ? (
                <label className="grid gap-1 text-sm">
                  <span className="text-muted-foreground text-xs">{copy.whichSheet}</span>
                  <select
                    className="border-input bg-background h-9 rounded-md border px-2"
                    value={state.sheetIndex}
                    onChange={(event) => pickSheet(Number(event.target.value))}
                  >
                    {state.sheets.map((sheet, index) => (
                      <option key={`${sheet.name}-${index}`} value={index}>
                        {sheet.name || index + 1}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <label className="grid gap-1 text-sm">
                <span className="text-muted-foreground text-xs">{copy.headingRow}</span>
                <select
                  className="border-input bg-background h-9 rounded-md border px-2"
                  value={state.headerRow}
                  onChange={(event) => onChange({ ...state, headerRow: Number(event.target.value) })}
                >
                  <option value={-1}>{copy.noHeadingRow}</option>
                  {rows.slice(0, 30).map((row, index) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: rows have no identity
                    <option key={index} value={index}>
                      {index + 1}:{" "}
                      {row
                        .filter((value) => value != null && String(value).trim() !== "")
                        .slice(0, 4)
                        .map((value) => String(value).trim().slice(0, 16))
                        .join(" | ")}
                    </option>
                  ))}
                </select>
              </label>
              {(["description", "unit", "quantity", "ref"] as const).map((field) => (
                <label key={field} className="grid gap-1 text-sm">
                  <span className="text-muted-foreground text-xs">{copy.columnFor[field]}</span>
                  <select
                    className="border-input bg-background h-9 rounded-md border px-2"
                    value={state.columns[field]}
                    onChange={(event) =>
                      onChange({ ...state, columns: { ...state.columns, [field]: Number(event.target.value) } })
                    }
                  >
                    <option value={-1}>{copy.noColumn}</option>
                    {Array.from({ length: width }, (_, index) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: columns are positions
                      <option key={index} value={index}>
                        {columnLabel(index)}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>

            <div className="grid gap-2 rounded-md border p-3">
              <p className="text-sm font-semibold">{copy.whatWeRead}</p>
              {result && result.lineCount > 0 ? (
                <>
                  <p className="text-sm">
                    {interpolate(copy.readSummary, { lines: result.lineCount, sections: result.sections.length })}
                  </p>
                  {leftOut > 0 ? (
                    <p className="text-muted-foreground text-xs">{interpolate(copy.skippedSummary, { n: leftOut })}</p>
                  ) : null}
                  {unreadable.length > 0 ? (
                    <p className="text-xs text-amber-700 dark:text-amber-400">
                      {interpolate(copy.unreadableQuantities, {
                        n: unreadable.length,
                        rows: unreadable
                          .slice(0, 12)
                          .map((item) => item.row)
                          .join(", "),
                      })}
                    </p>
                  ) : null}
                  <div className="max-h-64 overflow-auto rounded border text-xs">
                    <table className="w-full border-collapse">
                      <tbody>
                        {preview.map((section) => (
                          <PreviewSection key={section.id} section={section} copy={copy} />
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="text-muted-foreground text-xs">{copy.howRead}</p>
                </>
              ) : (
                <p className="text-sm text-amber-700 dark:text-amber-400">{copy.nothingRead}</p>
              )}
            </div>

            {state.source === "file" && hasLines ? (
              <div className="flex flex-wrap gap-4 text-sm">
                {(["append", "replace"] as const).map((mode) => (
                  <label key={mode} className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="boq-import-mode"
                      className="accent-primary"
                      checked={state.mode === mode}
                      onChange={() => onChange({ ...state, mode })}
                    />
                    {mode === "append" ? copy.addToSheet : copy.replaceSheet}
                  </label>
                ))}
              </div>
            ) : null}
          </>
        ) : null}

        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={onCancel}>
            {copy.cancel}
          </Button>
          <Button type="button" disabled={!result || result.lineCount === 0} onClick={() => result && onApply(result)}>
            {interpolate(copy.confirmImport, { n: result?.lineCount ?? 0 })}
          </Button>
        </div>
      </div>
    </div>
  );
}

function PreviewSection({ section, copy }: { section: BoqSheetSection; copy: BoqSheetCopy }) {
  const shown = section.lines.slice(0, 5);
  return (
    <>
      <tr className="bg-muted/60">
        <td colSpan={4} className="px-2 py-1 font-semibold">
          {section.title === PASTE_MARKER ? "↳" : section.title}
          <span className="text-muted-foreground ms-2 font-normal">
            {interpolate(copy.lineCount, { n: section.lines.length })}
          </span>
        </td>
      </tr>
      {shown.map((line) => (
        <tr key={line.id} className="border-t align-top">
          <td className="px-2 py-1" dir="ltr">
            {line.ref}
          </td>
          <td className="px-2 py-1" dir="auto">
            {line.description.length > 140 ? `${line.description.slice(0, 140)}…` : line.description}
          </td>
          <td className="px-2 py-1">{line.unit}</td>
          <td className="px-2 py-1 text-end tabular-nums" dir="ltr">
            {line.quantity ?? "—"}
          </td>
        </tr>
      ))}
    </>
  );
}

/**
 * The BOQ part of the tender's Documents step: build the sheet here (default) or upload a file as before.
 * `uploadSlot` is the existing upload box, shown unchanged when the owner picks "Upload a BOQ file".
 */
export function BoqChoice({
  anchorId,
  label,
  projectId,
  locale,
  selectedFileVersionId,
  upload,
  onUse,
  uploadSlot,
}: {
  anchorId: string;
  label: string;
  projectId: string;
  locale: DashboardLocale;
  selectedFileVersionId: string;
  upload: (kind: "boq", file: File) => Promise<UploadResult>;
  onUse: (fileVersionId: string) => void;
  uploadSlot: React.ReactNode;
}) {
  const copy = boqSheetCopy[locale];
  const [mode, setMode] = useState<"build" | "upload">("build");
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: only stops Enter in a sheet box from submitting the tender form
    <section
      id={anchorId}
      tabIndex={-1}
      className="grid gap-3 rounded-lg border p-4"
      onKeyDown={(event) => {
        if (event.key === "Enter" && (event.target as HTMLElement).tagName === "INPUT") event.preventDefault();
      }}
    >
      <h3 className="text-sm font-semibold">{label}</h3>
      <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label={label}>
        {(["build", "upload"] as const).map((value) => (
          <label
            key={value}
            className={`flex cursor-pointer items-start gap-3 rounded-md border px-3 py-2 text-sm ${mode === value ? "border-primary bg-primary/5" : ""}`}
          >
            <input
              type="radio"
              name={`${anchorId}-mode`}
              className="accent-primary mt-1 size-4"
              checked={mode === value}
              onChange={() => setMode(value)}
            />
            <span>
              <span className="block font-medium">{value === "build" ? copy.choiceBuild : copy.choiceUpload}</span>
              <span className="text-muted-foreground block text-xs">
                {value === "build" ? copy.choiceBuildHelp : copy.choiceUploadHelp}
              </span>
            </span>
          </label>
        ))}
      </div>
      {mode === "build" ? (
        <BoqSheetBuilder
          projectId={projectId}
          locale={locale}
          selectedFileVersionId={selectedFileVersionId}
          upload={upload}
          onUse={onUse}
        />
      ) : (
        uploadSlot
      )}
    </section>
  );
}

/** The Type column title with a (?) that explains the three kinds with examples. */
function KindHeader({ copy }: { copy: BoqSheetCopy }) {
  return (
    <span className="inline-flex items-center gap-1">
      {copy.kind}
      <Popover>
        <PopoverTrigger
          type="button"
          aria-label={copy.kindsHelpOpen}
          className="text-muted-foreground hover:text-foreground rounded-full"
        >
          <CircleHelp className="size-4" />
        </PopoverTrigger>
        <PopoverContent
          className="max-h-(--radix-popover-content-available-height) w-80 max-w-[calc(100vw-2rem)] overflow-y-auto text-sm font-normal"
          align="center"
          collisionPadding={16}
        >
          <p className="mb-2 font-semibold">{copy.kindsHelpTitle}</p>
          <ul className="grid gap-3">
            {copy.kindsGuide.map((kind) => (
              <li key={kind.name}>
                <p className="font-medium">{kind.name}</p>
                <p className="text-muted-foreground">{kind.what}</p>
                <p className="text-muted-foreground mt-0.5 text-xs">{kind.example}</p>
              </li>
            ))}
          </ul>
        </PopoverContent>
      </Popover>
    </span>
  );
}
