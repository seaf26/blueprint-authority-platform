"use client";

/**
 * Owner request 18 Dec 2026: the new-tender form lists the project's BOQ sheets (المقايسات) so one can be chosen
 * directly. A sheet already saved as a BOQ file and unchanged since is chosen as that file; otherwise the sheet is
 * written as an Excel file into Project Documents and linked first (the same steps as "Save as a BOQ file for tenders").
 */
import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { type BoqSheetSection, sheetToXlsx } from "@/lib/boq-sheet.mjs";
import { boqSheetCopy } from "@/lib/i18n/boq-sheet-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { interpolate } from "@/lib/i18n/dashboard-locale";
import { csrfToken } from "@/lib/onboarding-client";

type SheetSummary = {
  id: string;
  title: string;
  recordVersion: number;
  updatedAt: string;
  issuedFileVersionId: string | null;
  changedSinceIssued: boolean;
  lineCount: number;
  sectionCount: number;
};
type UploadResult = { ok: true; fileVersionId: string } | { ok: false; denied: boolean };

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function safeFileName(title: string): string {
  return (title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "BOQ").slice(0, 120);
}

async function call(method: "GET" | "POST", url: string, body?: unknown): Promise<Record<string, unknown> | null> {
  try {
    const headers: Record<string, string> = {};
    if (method === "POST") {
      headers["Content-Type"] = "application/json";
      headers["X-CSRF-Token"] = csrfToken() ?? "";
    }
    const response = await fetch(url, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) return null;
    const payload = (await response.json().catch(() => null)) as { data?: Record<string, unknown> } | null;
    return payload?.data ?? null;
  } catch {
    return null;
  }
}

export function BoqSheetChoice({
  projectId,
  locale,
  selectedFileVersionId,
  currentFileVersionIds,
  upload,
  onChoose,
}: {
  projectId: string;
  locale: DashboardLocale;
  selectedFileVersionId: string;
  /** Current BOQ file versions in Project Documents: only these can go into a tender. */
  currentFileVersionIds: string[];
  upload: (file: File) => Promise<UploadResult>;
  onChoose: (fileVersionId: string) => void;
}) {
  const words = boqSheetCopy[locale];
  const base = `/api/projects/${encodeURIComponent(projectId)}/boq-sheets`;
  const [sheets, setSheets] = useState<SheetSummary[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ id: string; text: string } | null>(null);

  const load = useCallback(async () => {
    const data = await call("GET", base);
    setSheets(Array.isArray(data?.sheets) ? (data.sheets as SheetSummary[]) : []);
  }, [base]);

  useEffect(() => {
    void load();
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [load]);

  // A sheet's file is usable as is only if it is unchanged and still the current version of its document.
  const fileReady = (sheet: SheetSummary) =>
    Boolean(sheet.issuedFileVersionId) &&
    !sheet.changedSinceIssued &&
    currentFileVersionIds.includes(sheet.issuedFileVersionId ?? "");

  async function choose(sheet: SheetSummary) {
    setError(null);
    if (fileReady(sheet) && sheet.issuedFileVersionId) {
      onChoose(sheet.issuedFileVersionId);
      return;
    }
    setBusy(sheet.id);
    const full = await call("GET", `${base}/${sheet.id}`);
    const data = full?.sheet as
      | { title: string; currency: string; sections: BoqSheetSection[]; recordVersion: number }
      | undefined;
    if (!data) {
      setBusy(null);
      setError({ id: sheet.id, text: words.chooseFailed });
      return;
    }
    const bytes = sheetToXlsx(
      { title: data.title, currency: data.currency, sections: data.sections },
      words.xlsx,
      locale === "ar",
    );
    // Sheets with the same name would share one document (and push each other's file out of date): give them their own.
    const sameName = (sheets ?? []).filter((one) => one.title.trim() === data.title.trim()).length > 1;
    const name = sameName ? `${data.title} (${sheet.id.slice(0, 6)})` : data.title;
    const uploaded = await upload(new File([bytes as BlobPart], `${safeFileName(name)}.xlsx`, { type: XLSX_TYPE }));
    if (!uploaded.ok) {
      setBusy(null);
      setError({ id: sheet.id, text: uploaded.denied ? words.chooseDenied : words.chooseFailed });
      return;
    }
    const issued = await call("POST", `${base}/${sheet.id}/issue`, {
      fileVersionId: uploaded.fileVersionId,
      recordVersion: data.recordVersion,
    });
    setBusy(null);
    if (!issued) {
      setError({ id: sheet.id, text: words.chooseFailed });
      return;
    }
    onChoose(uploaded.fileVersionId);
    void load();
  }

  if (sheets === null || sheets.length === 0) {
    return sheets === null ? null : <p className="text-muted-foreground text-sm">{words.mySheetsEmpty}</p>;
  }
  const date = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { day: "numeric", month: "short" });
  return (
    <div className="grid gap-2">
      <div>
        <p className="text-sm font-medium">{words.mySheetsTitle}</p>
        <p className="text-muted-foreground text-xs">{words.mySheetsHelp}</p>
      </div>
      <ul className="grid gap-2">
        {sheets.map((sheet) => {
          const chosen =
            Boolean(selectedFileVersionId) && sheet.issuedFileVersionId === selectedFileVersionId && fileReady(sheet);
          let label = chosen ? `✓ ${words.chosen}` : words.choose;
          if (busy === sheet.id) label = words.choosing;
          return (
            <li
              key={sheet.id}
              className={`flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm ${
                chosen ? "border-primary bg-primary/5 ring-primary/30 ring-2" : ""
              }`}
            >
              <div className="min-w-0 flex-1">
                <p className="font-medium" dir="auto">
                  {sheet.title}
                </p>
                <p className="text-muted-foreground text-xs">
                  {interpolate(words.mySheetMeta, {
                    sections: sheet.sectionCount,
                    lines: sheet.lineCount,
                    date: date.format(new Date(sheet.updatedAt.replace(" ", "T"))),
                  })}
                </p>
                {sheet.changedSinceIssued ? (
                  <p className="text-xs text-amber-700 dark:text-amber-400">{words.changedSince}</p>
                ) : null}
                {sheet.lineCount === 0 ? <p className="text-muted-foreground text-xs">{words.emptySheetNote}</p> : null}
                {error?.id === sheet.id ? (
                  <p role="alert" className="text-destructive text-xs">
                    {error.text}
                  </p>
                ) : null}
              </div>
              <Button
                type="button"
                size="sm"
                variant={chosen ? "default" : "outline"}
                disabled={busy !== null || chosen || sheet.lineCount === 0}
                onClick={() => void choose(sheet)}
              >
                {label}
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
