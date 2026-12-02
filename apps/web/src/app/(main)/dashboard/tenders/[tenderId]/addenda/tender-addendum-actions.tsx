"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, interpolate, type DashboardLocale } from "@/lib/i18n/dashboard-locale";
import type { TenderAddendumWorkspace } from "@/server/auth/dashboard-data.mjs";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";

function csrfToken(): string | null {
  const cookie = document.cookie
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith("blueprint-csrf="));
  if (!cookie) return null;
  try { return decodeURIComponent(cookie.slice("blueprint-csrf=".length)); } catch { return null; }
}

export function TenderAddendumActions({
  tenderId,
  workspace,
  locale,
}: {
  tenderId: string;
  workspace: TenderAddendumWorkspace;
  locale: DashboardLocale;
}) {
  const copy = dashboardMessages[locale].workspace.documents;
  const draftKey = `tender:addendum:${tenderId}`;
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.addendaLeaveUnsavedConfirm);
  const commandId = useRef<{ fingerprint: string; id: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const supersededNumbers = new Set(workspace.publishedAddenda.map((item) => item.supersedesNumber).filter((value): value is number => value !== null));

  async function issue(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const csrf = csrfToken();
    if (!csrf) {
      setMessage(copy.addendaRefreshSession);
      return;
    }
    const data = new FormData(event.currentTarget);
    const clarificationId = data.get("clarification_id");
    const fileVersionIds = data
      .getAll("file_version_ids")
      .filter((value): value is string => typeof value === "string");
    const clarification = workspace.pendingScopeChanges.find((item) => item.clarificationId === clarificationId);
    const predecessorRaw = data.get("supersedes_number");
    const predecessorNumber = predecessorRaw === "" ? null : Number(predecessorRaw);
    if (
      !clarification || fileVersionIds.length === 0 ||
      (predecessorNumber !== null && (!Number.isSafeInteger(predecessorNumber) || !workspace.publishedAddenda.some((item) => item.number === predecessorNumber) || supersededNumbers.has(predecessorNumber)))
    ) {
      setMessage(copy.addendaChooseScopeAndFiles);
      return;
    }
    const payload = {
      source_clarification_id: clarification.clarificationId,
      source_response_version: clarification.responseVersion,
      expected_concurrency_version: workspace.packageRecordVersion,
      business_version: workspace.packageBusinessVersion,
      affected_file_version_ids: fileVersionIds,
      supersedes_number: predecessorNumber,
    };
    const fingerprint = JSON.stringify(payload);
    if (commandId.current?.fingerprint !== fingerprint) commandId.current = { fingerprint, id: crypto.randomUUID() };
    const attempt = commandId.current!;
    setPending(true);
    try {
      const response = await fetch(`/api/tenders/${encodeURIComponent(tenderId)}/addenda/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, "Idempotency-Key": attempt.id },
        body: JSON.stringify(payload),
      });
      const body = await response.json();
      if (response.status === 202 || response.status === 200) {
        commandId.current = null;
        clearDirty(draftKey);
        setMessage(interpolate(copy.addendaIssued, { number: body.number ?? body.data?.number ?? "" }));
        window.location.reload();
      } else {
        if ([403, 404, 409, 422].includes(response.status)) commandId.current = null;
        if (response.status === 409)
          setMessage(copy.addendaChanged);
        else if (response.status === 422)
          setMessage(copy.addendaRejected);
        else setMessage(copy.addendaCannotIssue);
      }
    } catch {
      setMessage(copy.addendaNetwork);
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.addendaIssueTitle}</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-5"
          dir={locale === "ar" ? "rtl" : "ltr"}
          lang={locale}
          onChange={() => markDirty(draftKey)}
          onSubmit={issue}
        >
          {hasUnsavedChanges ? <p className="text-muted-foreground text-sm" role="status">{copy.addendaUnsavedStatus}</p> : null}
          <fieldset disabled={pending} className="contents">
          <label className="grid gap-2 text-sm font-medium">
            {copy.addendaScopeChange}
            <select name="clarification_id" required className="bg-background h-10 rounded-md border px-3 font-normal">
              <option value="">{copy.addendaChooseScopeChange}</option>
              {workspace.pendingScopeChanges.map((item) => (
                <option key={item.clarificationId} value={item.clarificationId} dir="auto">
                  {item.questionText}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-2 text-sm font-medium">
            {copy.addendaSupersedesLabel}
            <select name="supersedes_number" defaultValue="" className="bg-background h-10 rounded-md border px-3 font-normal">
              <option value="">{copy.addendaNoSupersession}</option>
              {workspace.publishedAddenda
                .filter((item) => !supersededNumbers.has(item.number))
                .map((item) => (
                  <option key={item.number} value={item.number}>{interpolate(copy.addendaPredecessorOption, { number: item.number })}</option>
                ))}
            </select>
          </label>
          <div className="space-y-2">
            <p className="text-sm font-medium">{copy.addendaReplacementFiles}</p>
            {workspace.currentDocuments.length ? (
              workspace.currentDocuments.map((document) => (
                <label key={document.fileVersionId} className="flex items-start gap-3 rounded-md border p-3 text-sm">
                  <input type="checkbox" name="file_version_ids" value={document.fileVersionId} className="mt-1" />
                  <span>
                    <span className="font-medium">
                      {document.title} · {copy[
                        document.kind === "boq"
                          ? "addendaKindBoq"
                          : document.kind === "conditions"
                            ? "addendaKindConditions"
                            : "addendaKindSpecifications"
                      ]}
                    </span>
                    <span className="text-muted-foreground block">
                      {interpolate(copy.addendaCurrentVersion, { version: document.version })} ·{" "}
                      <span dir="auto">{document.filename}</span>
                    </span>
                  </span>
                </label>
              ))
            ) : (
              <p className="text-muted-foreground text-sm">{copy.addendaNoNewVersions}</p>
            )}
          </div>
          <Button type="submit" disabled={pending || workspace.currentDocuments.length === 0}>
            {pending ? copy.addendaIssuing : copy.addendaIssue}
          </Button>
          {message ? (
            <p aria-live="polite" className="text-muted-foreground text-sm">
              {message}
            </p>
          ) : null}
          </fieldset>
        </form>
      </CardContent>
    </Card>
  );
}
