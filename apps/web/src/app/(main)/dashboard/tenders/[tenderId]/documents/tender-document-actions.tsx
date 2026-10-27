"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { IssuedTenderDocumentPackage } from "@/server/auth/dashboard-data.mjs";

function csrfToken(): string | null {
  if (typeof document === "undefined") return null;
  const cookie = document.cookie
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith("ba_csrf="));
  return cookie ? decodeURIComponent(cookie.slice("ba_csrf=".length)) : null;
}

export function TenderDocumentActions({
  tenderId,
  packageData,
}: {
  tenderId: string;
  packageData: IssuedTenderDocumentPackage;
}) {
  const command = useRef<string | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function ask(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const csrf = csrfToken();
    if (!csrf) {
      setMessage("Refresh this page to restore the secure session.");
      return;
    }
    const data = new FormData(event.currentTarget);
    const fileVersionId = data.get("source-file-version-id");
    const question = data.get("question-text");
    if (typeof fileVersionId !== "string" || typeof question !== "string" || !question.trim()) return;
    command.current ??= crypto.randomUUID();
    setPending(true);
    try {
      const response = await fetch(`/api/tenders/${encodeURIComponent(tenderId)}/clarifications`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, "Idempotency-Key": command.current },
        body: JSON.stringify({
          expected_concurrency_version: 1,
          business_version: packageData.packageBusinessVersion,
          source_file_version_id: fileVersionId,
          question_text: question.trim(),
        }),
      });
      const body = await response.json();
      if (response.status === 201 && typeof body.clarificationId === "string") {
        command.current = null;
        form.reset();
        setMessage(
          `Question recorded (${body.clarificationId}). It is visible to your account and the appointed Project Director.`,
        );
      } else {
        if ([403, 404, 409, 422].includes(response.status)) command.current = null;
        if (response.status === 403) setMessage("Your current account cannot submit a clarification.");
        else if (response.status === 422)
          setMessage("The clarification window may be closed, or the request needs correction.");
        else setMessage("The clarification could not be submitted. Refresh and try again.");
      }
    } catch {
      setMessage("The request could not reach the server. Retry with the same details.");
    } finally {
      setPending(false);
    }
  }

  async function acknowledge(number: number, addendumVersion: number) {
    const csrf = csrfToken();
    if (!csrf) {
      setMessage("Refresh this page to restore the secure session.");
      return;
    }
    setPending(true);
    try {
      const response = await fetch(`/api/tenders/${encodeURIComponent(tenderId)}/addenda/${number}/acknowledge`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify({
          expected_concurrency_version: 1,
          business_version: packageData.packageBusinessVersion,
          addendum_version: addendumVersion,
        }),
      });
      if (response.status === 202) {
        window.location.reload();
        return;
      }
      if (response.status === 403)
        setMessage("Your current qualified Estimator role cannot acknowledge this addendum.");
      else if (response.status === 409) setMessage("This addendum is already acknowledged or has changed.");
      else setMessage("The acknowledgement could not be recorded.");
    } catch {
      setMessage("The request could not reach the server. Refresh to check the current acknowledgement status.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-4">
      {packageData.addenda.length ? (
        <Card>
          <CardHeader>
            <CardTitle>Issued addenda</CardTitle>
            <CardDescription>
              Review each exact replacement file. Your company must acknowledge every addendum before submitting a bid.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {packageData.addenda.map((addendum) => (
              <div
                key={addendum.number}
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3"
              >
                <div className="text-sm">
                  <p className="font-medium">
                    Addendum {addendum.number} · version {addendum.businessVersion}
                  </p>
                  <p className="text-muted-foreground">
                    {addendum.changedFileVersionIds.length} exact changed file versions
                  </p>
                </div>
                {addendum.acknowledged ? (
                  <span className="text-sm font-medium">Acknowledged</span>
                ) : (
                  <Button
                    size="sm"
                    disabled={pending}
                    onClick={() => acknowledge(addendum.number, addendum.businessVersion)}
                  >
                    Acknowledge
                  </Button>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>Ask about an issued document</CardTitle>
          <CardDescription>
            Questions refer to one exact file version. Questions and answers stay with your company and the appointed
            Project Director until an Owner publishes a numbered addendum.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form className="grid gap-3" onSubmit={ask}>
            <label className="grid gap-2 text-sm font-medium" htmlFor="source-file-version-id">
              Document version
              <select
                id="source-file-version-id"
                name="source-file-version-id"
                required
                className="border-input bg-background h-9 rounded-lg border px-3 text-sm"
              >
                <option value="">Choose an issued document</option>
                {packageData.documents.map((document) => (
                  <option key={document.fileVersionId} value={document.fileVersionId}>
                    {document.kind} · {document.fileVersionId}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-2 text-sm font-medium" htmlFor="question-text">
              Your question
              <textarea
                id="question-text"
                name="question-text"
                required
                maxLength={10000}
                rows={3}
                className="border-input bg-background rounded-lg border px-3 py-2 text-sm"
              />
            </label>
            <div>
              <Button type="submit" disabled={pending}>
                {pending ? "Submitting…" : "Submit clarification"}
              </Button>
            </div>
            {message ? (
              <p role="status" className="text-muted-foreground text-sm">
                {message}
              </p>
            ) : null}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
