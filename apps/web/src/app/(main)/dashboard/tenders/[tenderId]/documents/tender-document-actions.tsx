"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { type dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import type { IssuedTenderDocumentPackage } from "@/server/auth/dashboard-data.mjs";

import { TenderIssuedFilePreview } from "./private-file-preview";

type IssuedDocumentsCopy = {
  [Key in keyof (typeof dashboardMessages)["en"]["issuedDocuments"]]: string;
};

type AcknowledgementErrorCopy = Pick<
  IssuedDocumentsCopy,
  | "refreshSession"
  | "acknowledgementDenied"
  | "acknowledgementUnavailable"
  | "acknowledgementConflict"
  | "acknowledgementFailed"
  | "acknowledgementInvalid"
  | "acknowledgementUnconfirmed"
>;

export function acknowledgementErrorForStatus(status: number, copy: AcknowledgementErrorCopy): string {
  if (status === 401) return copy.refreshSession;
  if (status === 403) return copy.acknowledgementDenied;
  if (status === 404) return copy.acknowledgementUnavailable;
  if (status === 409) return copy.acknowledgementConflict;
  if (status === 422) return copy.acknowledgementInvalid;
  if (status >= 500) return copy.acknowledgementUnconfirmed;
  return copy.acknowledgementFailed;
}

function csrfToken(): string | null {
  if (typeof document === "undefined") return null;
  const cookie = document.cookie
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith("blueprint-csrf="));
  if (!cookie) return null;
  try {
    return decodeURIComponent(cookie.slice("blueprint-csrf=".length));
  } catch {
    return null;
  }
}

export function TenderDocumentActions({
  tenderId,
  packageData,
  packageNumber,
  copy,
  locale,
  part,
  onAsked,
}: {
  tenderId: string;
  packageData: IssuedTenderDocumentPackage;
  packageNumber: string | null;
  copy: IssuedDocumentsCopy;
  locale: DashboardLocale;
  /** The addenda sit above the bid and the question box under the chat thread; both show when not said. */
  part?: "addenda" | "chat";
  /** Called once a question is recorded, so the chat above shows it at once. */
  onAsked?: () => void;
}) {
  const command = useRef<{ fingerprint: string; id: string } | null>(null);
  const clarificationDraftKey = `tender:clarification:${tenderId}`;
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.clarificationLeaveConfirm);
  const acknowledgementCommands = useRef(new Map<number, string>());
  const [pending, setPending] = useState(false);
  const [uncertainClarification, setUncertainClarification] = useState(false);
  const [message, setMessage] = useState("");

  async function ask(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    const form = event.currentTarget;
    const csrf = csrfToken();
    if (!csrf) {
      setMessage(copy.refreshSession);
      return;
    }
    const data = new FormData(event.currentTarget);
    const fileVersionId = data.get("source-file-version-id");
    const question = data.get("question-text");
    if (typeof fileVersionId !== "string" || typeof question !== "string" || !question.trim()) return;
    const payload = {
      expected_concurrency_version: packageData.packageRecordVersion,
      business_version: packageData.packageBusinessVersion,
      source_file_version_id: fileVersionId,
      question_text: question.trim(),
    };
    const fingerprint = JSON.stringify(payload);
    if (command.current?.fingerprint !== fingerprint) command.current = { fingerprint, id: crypto.randomUUID() };
    const attempt = command.current!;
    setPending(true);
    try {
      const response = await fetch(`/api/tenders/${encodeURIComponent(tenderId)}/clarifications`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, "Idempotency-Key": attempt.id },
        body: JSON.stringify(payload),
      });
      const body = await response.json();
      if (response.status === 201 && typeof body.clarificationId === "string") {
        command.current = null;
        form.reset();
        clearDirty(clarificationDraftKey);
        setMessage("");
        onAsked?.();
      } else {
        if ([403, 404, 409, 422].includes(response.status)) command.current = null;
        else if (response.status >= 500 || response.ok) setUncertainClarification(true);
        if (response.status === 403) setMessage(copy.clarificationDenied);
        else if (response.status === 422) setMessage(copy.clarificationClosed);
        else setMessage(copy.clarificationFailed);
      }
    } catch {
      setUncertainClarification(true);
      setMessage(copy.clarificationUnavailable);
    } finally {
      setPending(false);
    }
  }

  async function acknowledge(number: number, addendumVersion: number) {
    setMessage("");
    const csrf = csrfToken();
    if (!csrf) {
      setMessage(copy.refreshSession);
      return;
    }
    const commandId = acknowledgementCommands.current.get(number) ?? crypto.randomUUID();
    acknowledgementCommands.current.set(number, commandId);
    setPending(true);
    try {
      const response = await fetch(`/api/tenders/${encodeURIComponent(tenderId)}/addenda/${number}/acknowledge`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, "Idempotency-Key": commandId },
        body: JSON.stringify({
          expected_concurrency_version: packageData.packageRecordVersion,
          business_version: packageData.packageBusinessVersion,
          addendum_version: addendumVersion,
        }),
      });
      if (response.status === 202 || response.status === 200) {
        acknowledgementCommands.current.delete(number);
        window.location.reload();
        return;
      }
      if ([401, 403, 404, 409, 422].includes(response.status)) acknowledgementCommands.current.delete(number);
      setMessage(acknowledgementErrorForStatus(response.status, copy));
    } catch {
      setMessage(copy.acknowledgementUnconfirmed);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-4" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      {part !== "chat" && packageNumber ? (
        <p className="text-sm font-medium">{interpolate(copy.packageNumber, { number: packageNumber })}</p>
      ) : null}
      {part !== "chat" && packageData.addenda.length ? (
        <Card>
          <CardHeader>
            <CardTitle>{copy.addendaTitle}</CardTitle>
            <CardDescription>{copy.addendaDescription}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {packageData.addenda.map((addendum) => (
              <div key={addendum.number} className="space-y-3 rounded-md border p-3">
                <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
                  <div>
                    <p className="font-medium">
                      {interpolate(copy.addendumVersion, {
                        number: addendum.number,
                        version: addendum.businessVersion,
                      })}
                    </p>
                    <p className="text-muted-foreground">
                      {interpolate(copy.changedFileCount, { count: addendum.changedFileVersionIds.length })}
                    </p>
                    {addendum.supersedesNumber !== undefined ? (
                      <p className="text-muted-foreground text-xs">
                        {copy.supersedesAddendum.split("{number}")[0]}
                        <bdi dir="ltr">
                          {new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(addendum.supersedesNumber)}
                        </bdi>
                        {copy.supersedesAddendum.split("{number}")[1]}
                      </p>
                    ) : null}
                  </div>
                  {addendum.acknowledged ? (
                    <span className="font-medium">{copy.acknowledged}</span>
                  ) : (
                    <Button
                      size="sm"
                      disabled={pending}
                      onClick={() => acknowledge(addendum.number, addendum.businessVersion)}
                    >
                      {copy.acknowledge}
                    </Button>
                  )}
                </div>
                <ul className="space-y-2">
                  {addendum.changedFileVersionIds.map((fileVersionId, index) => (
                    <li
                      key={fileVersionId}
                      className="bg-muted/40 flex flex-wrap items-center justify-between gap-3 rounded-md p-3"
                    >
                      <div className="min-w-0 space-y-1 text-sm">
                        <p className="font-medium">
                          {interpolate(copy.replacementFile, {
                            number: new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(index + 1),
                          })}
                        </p>
                        <details className="text-muted-foreground text-xs">
                          <summary className="w-fit cursor-pointer">{copy.fileReference}</summary>
                          <code className="mt-1 block break-all" dir="ltr">
                            {interpolate(copy.versionId, { id: fileVersionId })}
                          </code>
                        </details>
                      </div>
                      <TenderIssuedFilePreview
                        copy={copy}
                        fileLabel={interpolate(copy.replacementFile, {
                          number: new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(index + 1),
                        })}
                        fileVersionId={fileVersionId}
                        locale={locale}
                        tenderId={tenderId}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
      {message ? (
        <p role="status" className="text-muted-foreground text-sm">
          {message}
        </p>
      ) : null}
      {part !== "addenda" ? (
        <form className="grid gap-2 border-t pt-3" onChange={() => markDirty(clarificationDraftKey)} onSubmit={ask}>
          {hasUnsavedChanges ? (
            <p role="status" className="text-muted-foreground text-sm">
              {copy.clarificationUnsavedStatus}
            </p>
          ) : null}
          {uncertainClarification ? (
            <p role="alert" className="text-destructive text-sm">
              {copy.clarificationUnconfirmed}
            </p>
          ) : null}
          <fieldset disabled={pending || uncertainClarification} className="contents">
            <label className="flex flex-wrap items-center gap-2 text-sm" htmlFor="source-file-version-id">
              <span className="text-muted-foreground">{copy.documentVersion}</span>
              <select
                id="source-file-version-id"
                name="source-file-version-id"
                required
                className="border-input bg-background h-8 rounded-lg border px-2 text-sm"
              >
                <option value="">{copy.chooseDocument}</option>
                {packageData.documents.map((document, index) => (
                  <option key={document.fileVersionId} value={document.fileVersionId}>
                    {interpolate(copy.documentOption, {
                      kind: copy[document.kind as keyof typeof copy] ?? document.kind,
                      number: new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(index + 1),
                    })}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex items-end gap-2">
              <textarea
                id="question-text"
                name="question-text"
                aria-label={copy.yourQuestion}
                placeholder={copy.yourQuestion}
                dir="auto"
                required
                maxLength={10000}
                rows={2}
                className="border-input bg-background min-w-0 flex-1 rounded-2xl border px-3.5 py-2 text-sm"
                onKeyDown={(event) => {
                  if (event.key === "Enter" && (event.ctrlKey || event.metaKey))
                    event.currentTarget.form?.requestSubmit();
                }}
              />
              <Button type="submit" className="rounded-full" disabled={pending || uncertainClarification}>
                {pending ? copy.submittingClarification : copy.submitClarification}
              </Button>
            </div>
          </fieldset>
        </form>
      ) : null}
    </div>
  );
}
