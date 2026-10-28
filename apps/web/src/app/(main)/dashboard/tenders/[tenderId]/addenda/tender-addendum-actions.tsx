"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { TenderAddendumWorkspace } from "@/server/auth/dashboard-data.mjs";

function csrfToken(): string | null {
  const cookie = document.cookie
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith("ba_csrf="));
  return cookie ? decodeURIComponent(cookie.slice("ba_csrf=".length)) : null;
}

export function TenderAddendumActions({
  tenderId,
  workspace,
}: {
  tenderId: string;
  workspace: TenderAddendumWorkspace;
}) {
  const commandId = useRef<string | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function issue(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const csrf = csrfToken();
    if (!csrf) {
      setMessage("Refresh the page to restore your secure session.");
      return;
    }
    const data = new FormData(event.currentTarget);
    const clarificationId = data.get("clarification_id");
    const fileVersionIds = data
      .getAll("file_version_ids")
      .filter((value): value is string => typeof value === "string");
    const clarification = workspace.pendingScopeChanges.find((item) => item.clarificationId === clarificationId);
    if (!clarification || fileVersionIds.length === 0) {
      setMessage("Choose the scope change and at least one current replacement document.");
      return;
    }
    commandId.current ??= crypto.randomUUID();
    setPending(true);
    try {
      const response = await fetch(`/api/tenders/${encodeURIComponent(tenderId)}/addenda/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, "Idempotency-Key": commandId.current },
        body: JSON.stringify({
          source_clarification_id: clarification.clarificationId,
          source_response_version: clarification.responseVersion,
          expected_concurrency_version: workspace.packageRecordVersion,
          business_version: workspace.packageBusinessVersion,
          affected_file_version_ids: fileVersionIds,
        }),
      });
      const body = await response.json();
      if (response.status === 202 || response.status === 200) {
        commandId.current = null;
        setMessage(`Addendum ${body.number ?? body.data?.number ?? ""} issued. Reloading the current Tender records…`);
        window.location.reload();
      } else {
        if ([403, 404, 409, 422].includes(response.status)) commandId.current = null;
        if (response.status === 409)
          setMessage("The Tender changed. Refresh and review the latest versions before issuing.");
        else if (response.status === 422)
          setMessage("The deadline may have passed, or one of the selected versions is no longer available.");
        else setMessage("The addendum could not be issued. Check your current Owner grant and retry.");
      }
    } catch {
      setMessage("The request could not reach the server. Retry with the same selections.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Issue a numbered addendum</CardTitle>
      </CardHeader>
      <CardContent>
        <form className="space-y-5" onSubmit={issue}>
          <label className="grid gap-2 text-sm font-medium">
            Scope change
            <select name="clarification_id" required className="bg-background h-10 rounded-md border px-3 font-normal">
              <option value="">Select a scope change</option>
              {workspace.pendingScopeChanges.map((item) => (
                <option key={item.clarificationId} value={item.clarificationId}>
                  {item.questionText}
                </option>
              ))}
            </select>
          </label>
          <div className="space-y-2">
            <p className="text-sm font-medium">Replacement files to pin</p>
            {workspace.currentDocuments.length ? (
              workspace.currentDocuments.map((document) => (
                <label key={document.fileVersionId} className="flex items-start gap-3 rounded-md border p-3 text-sm">
                  <input type="checkbox" name="file_version_ids" value={document.fileVersionId} className="mt-1" />
                  <span>
                    <span className="font-medium">
                      {document.title} · {document.kind}
                    </span>
                    <span className="text-muted-foreground block">
                      Current version {document.version} · {document.filename}
                    </span>
                  </span>
                </label>
              ))
            ) : (
              <p className="text-muted-foreground text-sm">
                There are no new current document versions available to pin. Add a new version in the Project Documents
                register first.
              </p>
            )}
          </div>
          <Button type="submit" disabled={pending || workspace.currentDocuments.length === 0}>
            {pending ? "Issuing…" : "Issue addendum"}
          </Button>
          {message ? (
            <p aria-live="polite" className="text-muted-foreground text-sm">
              {message}
            </p>
          ) : null}
        </form>
      </CardContent>
    </Card>
  );
}
