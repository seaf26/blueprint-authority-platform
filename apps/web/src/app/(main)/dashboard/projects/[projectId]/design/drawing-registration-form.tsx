"use client";

import { useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { interpolate, type DashboardLocale, type DashboardLocaleCopy, type dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import { drawingWorkspaceCopy } from "@/lib/i18n/drawing-workspace-copy";

type Copy = DashboardLocaleCopy<typeof dashboardMessages.en.workspace.design.drawingRegistration>;
type Discipline = keyof Copy["disciplines"];

const DISCIPLINE_KEYS: Discipline[] = ["architectural", "structural", "mep", "low-current", "civil"];

function csrfToken(): string | null {
  const cookie = document.cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith("blueprint-csrf="));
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
  const router = useRouter();
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const dirtyKey = "design-drawing-registration";
  const commandId = useRef<string | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [number, setNumber] = useState("");

  function edited() {
    commandId.current = null;
    setMessage(null);
    markDirty(dirtyKey);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const discipline = form.get("discipline");
    const drawingNumber = form.get("drawing_number");
    const title = form.get("title");
    const drawingType = form.get("drawing_type");
    const scale = form.get("scale");
    const sheetSize = form.get("sheet_size");
    const projection = form.get("projection");
    const cadReference = form.get("cad_reference");
    if (
      typeof discipline !== "string" || !DISCIPLINE_KEYS.includes(discipline as Discipline) ||
      typeof drawingNumber !== "string" || typeof title !== "string" || typeof drawingType !== "string" ||
      typeof scale !== "string" ||
      typeof sheetSize !== "string" || typeof projection !== "string" || typeof cadReference !== "string"
    ) {
      setMessage(copy.invalid);
      return;
    }

    const csrf = csrfToken();
    if (!csrf) {
      setMessage(copy.sessionExpired);
      return;
    }
    let currentCommandId = commandId.current;
    if (!currentCommandId) {
      currentCommandId = crypto.randomUUID();
      commandId.current = currentCommandId;
    }
    setPending(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/design/projects/${encodeURIComponent(projectId)}/drawings`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({
          command_id: currentCommandId,
          discipline,
          drawing_number: drawingNumber,
          title,
          drawing_type: drawingType,
          scale: scale.trim() ? scale : null,
          // Optional sheet details (owner decision 10 Dec 2026); sent only when filled in.
          ...(sheetSize.trim() ? { sheet_size: sheetSize.trim() } : {}),
          ...(projection ? { projection } : {}),
          ...(cadReference.trim() ? { cad_reference: cadReference.trim() } : {}),
        }),
      });
      const result = await response.json();
      if ((result?.status === "created" || result?.status === "replayed") && typeof result.drawingNumber === "string") {
        commandId.current = null;
        formElement.reset();
        setNumber("");
        clearDirty(dirtyKey);
        setMessage(interpolate(copy.registered, { number: result.drawingNumber }));
        router.refresh();
      } else {
        if (result?.status !== "unavailable") commandId.current = null;
        const text = messageForStatus(typeof result?.status === "string" ? result.status : "unavailable", copy);
        setMessage(text);
        if (result?.status === "unauthenticated") window.location.assign("/auth/v2/login");
      }
    } catch {
      setMessage(copy.network);
    } finally {
      setPending(false);
    }
  }

  const inputClass = "min-w-0";
  const sheet = drawingWorkspaceCopy[locale].sheetDetails;

  return (
    <section lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="space-y-3 rounded-lg border p-4">
      <div className="space-y-1">
        <h2 className="font-medium">{copy.title}</h2>
        <p className="text-muted-foreground text-sm">{copy.description}</p>
        <p className="text-muted-foreground text-xs">{copy.authorityNote}</p>
      </div>
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={submit}>
        <label className="grid gap-1 text-sm" htmlFor="design-drawing-discipline">
          {copy.discipline}
          <select id="design-drawing-discipline" name="discipline" required disabled={pending} onChange={edited} className="h-9 rounded-md border border-input bg-background px-3 text-sm">
            <option value="">{copy.chooseDiscipline}</option>
            {DISCIPLINE_KEYS.map((key) => <option key={key} value={key}>{copy.disciplines[key]}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm" htmlFor="design-drawing-number">
          {copy.drawingNumber}
          <Input id="design-drawing-number" name="drawing_number" required maxLength={128} dir="auto" disabled={pending} onChange={(event) => { edited(); setNumber(event.target.value); }} className={inputClass} />
        </label>
        {prefix && number.trim() && !number.trim().toUpperCase().startsWith(prefix.toUpperCase()) ? (
          <p className="rounded-md border border-warning/40 bg-warning-bg p-3 text-sm sm:col-span-2" role="status">
            {interpolate(copy.prefixWarning, { prefix })}
          </p>
        ) : null}
        <label className="grid gap-1 text-sm" htmlFor="design-drawing-title">
          {copy.drawingTitle}
          <Input id="design-drawing-title" name="title" required maxLength={255} dir="auto" disabled={pending} onChange={edited} className={inputClass} />
        </label>
        <label className="grid gap-1 text-sm" htmlFor="design-drawing-type">
          {copy.drawingType}
          <Input id="design-drawing-type" name="drawing_type" required maxLength={128} dir="auto" disabled={pending} onChange={edited} className={inputClass} />
        </label>
        <label className="grid gap-1 text-sm" htmlFor="design-drawing-scale">
          {copy.scale}
          <Input id="design-drawing-scale" name="scale" maxLength={64} dir="auto" disabled={pending} onChange={edited} className={inputClass} />
        </label>
        <label className="grid gap-1 text-sm" htmlFor="design-drawing-sheet-size">
          {interpolate(sheet.optionalLabel, { label: sheet.sheetSize })}
          <Input id="design-drawing-sheet-size" name="sheet_size" maxLength={32} dir="ltr" placeholder="A1" disabled={pending} onChange={edited} className={inputClass} />
        </label>
        <label className="grid gap-1 text-sm" htmlFor="design-drawing-projection">
          {interpolate(sheet.optionalLabel, { label: sheet.projection })}
          <select id="design-drawing-projection" name="projection" disabled={pending} onChange={edited} className="h-9 rounded-md border border-input bg-background px-3 text-sm">
            <option value="">{sheet.none}</option>
            <option value="first-angle">{sheet.projections["first-angle"]}</option>
            <option value="third-angle">{sheet.projections["third-angle"]}</option>
          </select>
        </label>
        <label className="grid gap-1 text-sm sm:col-span-2" htmlFor="design-drawing-cad-reference">
          {interpolate(sheet.optionalLabel, { label: sheet.cadReference })}
          <Input id="design-drawing-cad-reference" name="cad_reference" maxLength={128} dir="ltr" disabled={pending} onChange={edited} className={inputClass} />
        </label>
        <div className="flex flex-wrap items-end gap-3 sm:col-span-2">
          <Button type="submit" disabled={pending}>{pending ? copy.submitting : copy.submit}</Button>
          {hasUnsavedChanges ? <p role="status" className="text-muted-foreground text-sm">{copy.unsavedChanges}</p> : null}
          {message ? <p role="status" aria-live="polite" className="text-muted-foreground text-sm">{message}</p> : null}
        </div>
      </form>
    </section>
  );
}
