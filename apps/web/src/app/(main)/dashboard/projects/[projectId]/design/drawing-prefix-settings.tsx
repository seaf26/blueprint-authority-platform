"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type DashboardLocale, type DashboardLocaleCopy, type dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import type { ProjectDesignDrawingPrefixResult } from "@/server/auth/dashboard-data.mjs";

function csrfToken(): string | null {
  const cookie = document.cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith("blueprint-csrf="));
  if (!cookie) return null;
  try { return decodeURIComponent(cookie.slice("blueprint-csrf=".length)); } catch { return null; }
}

export function DrawingPrefixSettings({
  projectId,
  locale,
  result,
  copy,
}: {
  projectId: string;
  locale: DashboardLocale;
  result: ProjectDesignDrawingPrefixResult;
  copy: DashboardLocaleCopy<typeof dashboardMessages.en.workspace.design.drawingPrefixSettings>;
}) {
  const router = useRouter();
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const commandId = useRef<string | null>(null);
  const [prefix, setPrefix] = useState(result.status === "ready" ? result.prefix ?? "" : "");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const formEnabled = result.status === "ready";

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !formEnabled) return;
    const csrf = csrfToken();
    if (!csrf) { setMessage(copy.refreshSession); return; }
    if (prefix.length > 64 || (prefix.length > 0 && prefix.trim() !== prefix)) { setMessage(copy.invalid); return; }
    let command = commandId.current;
    if (!command) {
      command = crypto.randomUUID();
      commandId.current = command;
    }
    setPending(true);
    setMessage(null);
    try {
      const response = await fetch("/api/design/projects/" + encodeURIComponent(projectId) + "/drawing-prefix", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({
          prefix: prefix.length ? prefix : null,
          expected_settings_version: result.status === "ready" ? result.settingsVersion ?? 0 : 0,
          command_id: command,
        }),
      });
      const body = await response.json().catch(() => null);
      if (response.status === 200 && body?.status === "saved") {
        commandId.current = null;
        clearDirty("design-drawing-prefix");
        setMessage(copy.saved);
        router.refresh();
      } else if (response.status === 409) {
        commandId.current = null;
        setMessage(copy.conflict);
        router.refresh();
      } else if (response.status === 401) {
        setMessage(copy.refreshSession);
      } else if (response.status === 403 || response.status === 404) {
        setMessage(copy.denied);
      } else {
        if (response.status === 422) commandId.current = null;
        setMessage(response.status === 422 ? copy.invalid : copy.unavailable);
      }
    } catch {
      setMessage(copy.unavailable);
    } finally {
      setPending(false);
    }
  }

  const stateCopy = result.status === "ready"
    ? result.prefix ? copy.current.replace("{prefix}", result.prefix) : copy.unset
    : result.status === "inaccessible" ? copy.denied : copy.unavailable;

  return (
    <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>{copy.description}</CardDescription>
        <p className="text-muted-foreground text-xs">{copy.authorityNote}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="rounded-md border bg-muted/40 p-3 text-sm" role="status">{stateCopy}</p>
        {formEnabled ? (
          <form className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={save}>
            <label htmlFor="design-drawing-prefix" className="grid w-full gap-2 text-sm sm:max-w-md">
              <span>{copy.inputLabel}</span>
              <Input id="design-drawing-prefix" value={prefix} maxLength={64} dir="auto" placeholder={copy.placeholder} disabled={pending} onChange={(event) => { const value = event.target.value; setPrefix(value); setMessage(null); commandId.current = null; if (value === (result.prefix ?? "")) clearDirty("design-drawing-prefix"); else markDirty("design-drawing-prefix"); }} />
            </label>
            <Button disabled={pending || (prefix || null) === result.prefix} type="submit">
              {pending ? copy.saving : copy.save}
            </Button>
          </form>
        ) : null}
        {hasUnsavedChanges ? <p role="status" className="text-sm text-muted-foreground">{copy.unsavedChanges}</p> : null}
        {message ? <p role="status" className="text-muted-foreground text-sm">{message}</p> : null}
      </CardContent>
    </Card>
  );
}
