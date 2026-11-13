"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import { type DashboardLocaleCopy, dashboardMessages } from "@/lib/i18n/dashboard-locale";

function csrfToken(): string | null {
  const cookie = document.cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith("blueprint-csrf="));
  if (!cookie) return null;
  try { return decodeURIComponent(cookie.slice("blueprint-csrf=".length)); } catch { return null; }
}

export function DesignDependencyCloseForm({
  projectId,
  dependencyId,
  recordVersion,
  locale,
  copy,
}: {
  projectId: string;
  dependencyId: string;
  recordVersion: number;
  locale: "en" | "ar";
  copy: DashboardLocaleCopy<typeof dashboardMessages.en.workspace.design.coordinationDependencies>;
}) {
  const router = useRouter();
  const [resolution, setResolution] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const commandId = useRef<string | null>(null);
  const dirtyKey = `design-dependency-close:${dependencyId}`;
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = resolution.trim();
    if (pending || !trimmed || trimmed.length > 2000) return;
    const csrf = csrfToken();
    if (!csrf) { setMessage(copy.sessionExpired); return; }
    const command = commandId.current ?? crypto.randomUUID();
    commandId.current = command;
    setPending(true);
    setMessage(null);
    try {
      const response = await fetch(
        `/api/design/projects/${encodeURIComponent(projectId)}/dependencies/${encodeURIComponent(dependencyId)}/close`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
          body: JSON.stringify({ command_id: command, expected_record_version: recordVersion, resolution: trimmed }),
        },
      );
      const body = await response.json().catch(() => null);
      if (response.status === 200 && body?.status === "closed") {
        commandId.current = null;
        clearDirty(dirtyKey);
        setMessage(copy.closed);
        router.refresh();
      } else if (response.status === 401) {
        setMessage(copy.sessionExpired);
      } else if (response.status === 403 || response.status === 404) {
        commandId.current = null;
        setMessage(copy.closeDenied);
        router.refresh();
      } else if (response.status === 409) {
        commandId.current = null;
        setMessage(copy.closeConflict);
        router.refresh();
      } else if (response.status === 422) {
        commandId.current = null;
        setMessage(copy.closeInvalid);
      } else {
        setMessage(copy.closeUnavailable);
      }
    } catch {
      setMessage(copy.closeUnavailable);
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="mt-4 space-y-3 border-t pt-4" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} onSubmit={submit}>
      <label htmlFor={`dependency-resolution-${dependencyId}`} className="grid gap-2 text-sm font-medium">
        <span>{copy.resolutionLabel}</span>
        <Textarea
          id={`dependency-resolution-${dependencyId}`}
          value={resolution}
          maxLength={2000}
          dir="auto"
          required
          disabled={pending}
          onChange={(event) => {
            const value = event.target.value;
            setResolution(value);
            commandId.current = null;
            if (value.trim()) markDirty(dirtyKey);
            else clearDirty(dirtyKey);
          }}
        />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending || !resolution.trim()}>
          {pending ? copy.closePending : copy.closeAction}
        </Button>
        {message ? <p className="text-sm text-muted-foreground" role="status">{message}</p> : null}
      </div>
      {hasUnsavedChanges ? <p className="text-xs text-muted-foreground" role="status">{copy.unsavedChanges}</p> : null}
    </form>
  );
}
