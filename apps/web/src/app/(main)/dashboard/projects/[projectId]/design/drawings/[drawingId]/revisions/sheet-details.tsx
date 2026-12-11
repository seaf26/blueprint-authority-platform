"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { DrawingWorkspaceCopy } from "@/lib/i18n/drawing-workspace-copy";

// Owner, 10 Dec 2026: sheet details (scale, sheet size, projection, CAD file) are optional and entered by the
// designer. They show on the drawing only when filled in; the designer can add or correct them here.

export type DrawingSheetDetailsValue = {
  scale: string | null;
  sheetSize: string | null;
  projection: "first-angle" | "third-angle" | null;
  cadReference: string | null;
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

export function DrawingSheetDetails({
  projectId,
  drawingId,
  recordVersion,
  value,
  canEdit,
  copy,
}: {
  projectId: string;
  drawingId: string;
  recordVersion: number;
  value: DrawingSheetDetailsValue;
  canEdit: boolean;
  copy: DrawingWorkspaceCopy["sheetDetails"];
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(false);
  type MessageKey = "saved" | "stale" | "frozen" | "denied" | "invalid" | "failed" | "sessionExpired";
  // Keep which message to show, not its words, so it follows a language switch.
  const [message, setMessage] = useState<MessageKey | null>(null);

  const rows = [
    { label: copy.scale, text: value.scale },
    { label: copy.sheetSize, text: value.sheetSize },
    { label: copy.projection, text: value.projection ? copy.projections[value.projection] : null },
    { label: copy.cadReference, text: value.cadReference },
  ].filter((row): row is { label: string; text: string } => Boolean(row.text));

  if (rows.length === 0 && !canEdit) return null;

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (name: string) => {
      const entry = form.get(name);
      return typeof entry === "string" && entry.trim() ? entry.trim() : null;
    };
    const csrf = csrfToken();
    if (!csrf) {
      setMessage("sessionExpired");
      return;
    }
    setPending(true);
    setMessage(null);
    try {
      const response = await fetch(
        `/api/design/projects/${encodeURIComponent(projectId)}/drawings/${encodeURIComponent(drawingId)}/sheet-details`,
        {
          method: "PUT",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
          body: JSON.stringify({
            expected_record_version: recordVersion,
            scale: read("scale"),
            sheet_size: read("sheet_size"),
            projection: read("projection"),
            cad_reference: read("cad_reference"),
          }),
        },
      );
      const result = await response.json().catch(() => null);
      const status = typeof result?.status === "string" ? result.status : "unavailable";
      if (status === "saved") {
        setEditing(false);
        setMessage("saved");
        router.refresh();
        return;
      }
      if (status === "unauthenticated") {
        setMessage("sessionExpired");
        window.location.assign("/auth/v2/login");
        return;
      }
      setMessage(
        status === "stale"
          ? "stale"
          : status === "frozen"
            ? "frozen"
            : status === "forbidden"
              ? "denied"
              : status === "invalid"
                ? "invalid"
                : "failed",
      );
    } catch {
      setMessage("failed");
    } finally {
      setPending(false);
    }
  }

  return (
    <section aria-labelledby={`sheet-details-${drawingId}`} className="grid gap-2 rounded-lg border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={`sheet-details-${drawingId}`} className="font-medium text-sm">
          {copy.title}
        </h3>
        {canEdit && !editing ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setEditing(true);
              setMessage(null);
            }}
          >
            {rows.length > 0 ? copy.edit : copy.add}
          </Button>
        ) : null}
      </div>
      {rows.length > 0 && !editing ? (
        <dl className="grid grid-cols-[repeat(auto-fit,minmax(8rem,1fr))] gap-x-4 gap-y-2 text-sm">
          {rows.map((row) => (
            <div key={row.label} className="min-w-0">
              <dt className="text-muted-foreground text-xs">{row.label}</dt>
              <dd className="break-words">
                <bdi dir="auto">{row.text}</bdi>
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {rows.length === 0 && !editing ? <p className="text-muted-foreground text-sm">{copy.optional}</p> : null}
      {editing ? (
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={save}>
          <p className="text-muted-foreground text-xs sm:col-span-2">{copy.optional}</p>
          <label className="grid gap-1 text-sm" htmlFor={`sheet-scale-${drawingId}`}>
            {copy.scale}
            <Input
              id={`sheet-scale-${drawingId}`}
              name="scale"
              maxLength={64}
              dir="ltr"
              defaultValue={value.scale ?? ""}
              placeholder="1:100"
              disabled={pending}
            />
          </label>
          <label className="grid gap-1 text-sm" htmlFor={`sheet-size-${drawingId}`}>
            {copy.sheetSize}
            <Input
              id={`sheet-size-${drawingId}`}
              name="sheet_size"
              maxLength={32}
              dir="ltr"
              defaultValue={value.sheetSize ?? ""}
              placeholder="A1"
              disabled={pending}
            />
          </label>
          <label className="grid gap-1 text-sm" htmlFor={`sheet-projection-${drawingId}`}>
            {copy.projection}
            <select
              id={`sheet-projection-${drawingId}`}
              name="projection"
              defaultValue={value.projection ?? ""}
              disabled={pending}
              className="h-9 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">{copy.none}</option>
              <option value="first-angle">{copy.projections["first-angle"]}</option>
              <option value="third-angle">{copy.projections["third-angle"]}</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm" htmlFor={`sheet-cad-${drawingId}`}>
            {copy.cadReference}
            <Input
              id={`sheet-cad-${drawingId}`}
              name="cad_reference"
              maxLength={128}
              dir="ltr"
              defaultValue={value.cadReference ?? ""}
              disabled={pending}
            />
          </label>
          <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? copy.saving : copy.save}
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setEditing(false)}>
              {copy.cancel}
            </Button>
          </div>
        </form>
      ) : null}
      {message ? (
        <p role="status" aria-live="polite" className="text-muted-foreground text-sm">
          {copy[message]}
        </p>
      ) : null}
    </section>
  );
}
