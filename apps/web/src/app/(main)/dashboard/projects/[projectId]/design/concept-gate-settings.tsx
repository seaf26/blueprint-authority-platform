"use client";

import { useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import { type DashboardLocale, type DashboardLocaleCopy, type dashboardMessages } from "@/lib/i18n/dashboard-locale";
import type { ProjectDesignConceptGateResult } from "@/server/auth/dashboard-data.mjs";

function csrfToken(): string | null {
  const cookie = document.cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith("blueprint-csrf="));
  if (!cookie) return null;
  try {
    return decodeURIComponent(cookie.slice("blueprint-csrf=".length));
  } catch {
    return null;
  }
}

function gateValue(enabled: boolean | null) {
  return enabled === null ? "" : enabled ? "enabled" : "disabled";
}

export function ConceptGateSettings({
  projectId,
  locale,
  result,
  copy,
}: {
  projectId: string;
  locale: DashboardLocale;
  result: ProjectDesignConceptGateResult;
  copy: DashboardLocaleCopy<typeof dashboardMessages.en.workspace.design.conceptGate>;
}) {
  const router = useRouter();
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const commandId = useRef<string | null>(null);
  const [selection, setSelection] = useState(result.status === "ready" ? gateValue(result.enabled) : "");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function save() {
    if (pending || result.status !== "ready") return;
    const csrf = csrfToken();
    if (!csrf) {
      setMessage(copy.refreshSession);
      return;
    }
    const enabled = selection === "" ? null : selection === "enabled";
    let command = commandId.current;
    if (!command) {
      command = crypto.randomUUID();
      commandId.current = command;
    }
    setPending(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/design/projects/${encodeURIComponent(projectId)}/concept-gate`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({
          enabled,
          expected_settings_version: result.settingsVersion ?? 0,
          command_id: command,
        }),
      });
      const body = await response.json().catch(() => null);
      if (response.status === 200 && body?.status === "saved") {
        commandId.current = null;
        clearDirty("design-concept-gate");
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
      } else if (response.status === 422) {
        commandId.current = null;
        setMessage(copy.invalid);
      } else {
        setMessage(copy.unavailable);
      }
    } catch {
      setMessage(copy.unavailable);
    } finally {
      setPending(false);
    }
  }

  const selectedValue = selection === "" ? null : selection === "enabled";
  const statusCopy = result.status !== "ready"
    ? result.status === "inaccessible" ? copy.denied : copy.unavailable
    : result.state === "unset" ? copy.unset : result.enabled ? copy.enabled : copy.disabled;

  return (
    <Card id="concept-gate" className="scroll-mt-16" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>{copy.description}</CardDescription>
        <p className="text-muted-foreground text-xs">{copy.authorityNote}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="rounded-md border bg-muted/40 p-3 text-sm" role="status">{statusCopy}</p>
        {result.status === "ready" && result.enabled === true ? (
          <p className="text-muted-foreground text-sm">{copy.enabledUnavailable}</p>
        ) : null}
        {result.status === "ready" ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <label className="grid w-full gap-2 text-sm sm:max-w-md">
              <span>{copy.title}</span>
              <select
                className="border-input bg-background h-10 rounded-md border px-3"
                disabled={pending}
                onChange={(event) => {
                  const value = event.target.value;
                  setSelection(value);
                  commandId.current = null;
                  if ((value === "" ? null : value === "enabled") === result.enabled) clearDirty("design-concept-gate");
                  else markDirty("design-concept-gate");
                }}
                value={selection}
              >
                <option value="">{copy.unsetOption}</option>
                <option value="enabled">{copy.requireConcept}</option>
                <option value="disabled">{copy.noConceptRequirement}</option>
              </select>
            </label>
            <Button disabled={pending || selectedValue === result.enabled} onClick={save} type="button">
              {pending ? copy.saving : copy.save}
            </Button>
          </div>
        ) : null}
        {hasUnsavedChanges ? <p className="text-sm text-muted-foreground" role="status">{copy.unsavedChanges}</p> : null}
        {message ? <p className="text-sm text-muted-foreground" role="status">{message}</p> : null}
      </CardContent>
    </Card>
  );
}
