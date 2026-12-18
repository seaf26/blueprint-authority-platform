"use client";

import { useState } from "react";

import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { csrfToken } from "@/lib/onboarding-client";

import { BoqSheetBuilder } from "../new/boq-sheet-builder";

type UploadResult = { ok: true; fileVersionId: string } | { ok: false; denied: boolean };
type DocumentRow = {
  id: string;
  kind: string;
  title: string;
  version: number;
  isCurrent: boolean;
  fileVersionId: string;
};

async function projectDocuments(projectId: string): Promise<DocumentRow[] | null> {
  try {
    const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/documents`, {
      credentials: "same-origin",
      cache: "no-store",
    });
    const result = await response.json();
    return result?.status === "ready" && Array.isArray(result.documents) ? (result.documents as DocumentRow[]) : null;
  } catch {
    return null;
  }
}

/** The BOQ sheet builder on its own page. "Save as a BOQ file" puts the sheet into Project Documents as a BOQ file. */
export function BoqSheetsWorkspace({ projectId, locale }: { projectId: string; locale: DashboardLocale }) {
  const [lastFile, setLastFile] = useState("");

  async function upload(kind: "boq", file: File): Promise<UploadResult> {
    const csrf = csrfToken();
    if (!csrf) return { ok: false, denied: false };
    const documents = await projectDocuments(projectId);
    if (documents === null) return { ok: false, denied: false };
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
      const created = (await projectDocuments(projectId))?.find((item) => item.id === documentId && item.isCurrent);
      return created ? { ok: true, fileVersionId: created.fileVersionId } : { ok: false, denied: false };
    } catch {
      return { ok: false, denied: false };
    }
  }

  return (
    <section className="rounded-lg border p-4">
      <BoqSheetBuilder
        projectId={projectId}
        locale={locale}
        selectedFileVersionId={lastFile}
        upload={upload}
        onUse={setLastFile}
        standalone
      />
    </section>
  );
}
