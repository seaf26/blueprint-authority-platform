"use client";

import { useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { interpolate, type DashboardLocale, type DashboardLocaleCopy, type dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import type { DesignReceiptInboxItem, EligibleDesignReviewersResult } from "@/server/auth/dashboard-data.mjs";

import { RECEIPT_DONE_EVENT, type ReceiptDone, receiptDoneKey } from "./receipt-success-banner";
import { TransmittalFilePreview } from "./transmittal-file-preview";

type Props = {
  projectId: string;
  inboxItems: DesignReceiptInboxItem[];
  reviewers: EligibleDesignReviewersResult;
  locale: DashboardLocale;
  timeZone: string;
  copy: DashboardLocaleCopy<typeof dashboardMessages.en.workspace.design.transmittalReviewPage>;
};

type DesignDiscipline = keyof Props["copy"]["disciplines"];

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

export function ReceiptForm({ projectId, inboxItems, reviewers, locale, timeZone, copy }: Props) {
  const router = useRouter();
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedReceiptAssignment);
  const [selectedByTransmittal, setSelectedByTransmittal] = useState<Record<string, string[]>>({});
  const [pending, setPending] = useState<string | null>(null);
  const [messageByTransmittal, setMessageByTransmittal] = useState<Record<string, string>>({});
  const commandIds = useRef<Record<string, string>>({});

  function selected(transmittalId: string): string[] {
    return selectedByTransmittal[transmittalId] ?? [];
  }

  function setReviewerSelected(transmittalId: string, customerAccountId: string, checked: boolean) {
    commandIds.current[transmittalId] = "";
    markDirty(`design-transmittal-receipt:${transmittalId}`);
    setSelectedByTransmittal((current) => {
      const existing = current[transmittalId] ?? [];
      const next = checked
        ? [...new Set([...existing, customerAccountId])]
        : existing.filter((id) => id !== customerAccountId);
      return { ...current, [transmittalId]: next };
    });
  }

  async function submit(event: React.FormEvent<HTMLFormElement>, item: DesignReceiptInboxItem) {
    event.preventDefault();
    const csrf = csrfToken();
    const reviewersForReceipt = selected(item.transmittalId);
    if (!csrf) {
      setMessageByTransmittal((current) => ({ ...current, [item.transmittalId]: copy.refreshSecureSession }));
      return;
    }
    if (reviewersForReceipt.length === 0) {
      setMessageByTransmittal((current) => ({ ...current, [item.transmittalId]: copy.selectReviewer }));
      return;
    }

    const commandId = commandIds.current[item.transmittalId] || crypto.randomUUID();
    commandIds.current[item.transmittalId] = commandId;
    setPending(item.transmittalId);
    setMessageByTransmittal((current) => ({ ...current, [item.transmittalId]: "" }));
    try {
      const response = await fetch(
        `/api/design/projects/${encodeURIComponent(projectId)}/transmittals/${encodeURIComponent(item.transmittalId)}/receive`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
          body: JSON.stringify({
            command_id: commandId,
            business_version: item.sourceBusinessVersion,
            concurrency_version: item.expectedConcurrencyVersion,
            reviewer_customer_account_ids: reviewersForReceipt,
          }),
        },
      );
      const result = await response.json();
      if (result?.status === "received") {
        commandIds.current[item.transmittalId] = "";
        clearDirty(`design-transmittal-receipt:${item.transmittalId}`);
        setMessageByTransmittal((current) => ({ ...current, [item.transmittalId]: copy.receiptRecorded }));
        // The package leaves this list on refresh; leave a note for the green banner at the top of the page.
        const done: ReceiptDone = {
          issueNumber: item.issueNumber,
          reviewers: reviewers.status === "ready"
            ? reviewers.reviewers
                .filter((reviewer) => reviewersForReceipt.includes(reviewer.customerAccountId))
                .map((reviewer) => reviewer.label.replace(/\s*\(.*\)\s*$/, ""))
            : [],
          at: Date.now(),
        };
        try {
          sessionStorage.setItem(receiptDoneKey(projectId), JSON.stringify(done));
        } catch {}
        window.dispatchEvent(new Event(RECEIPT_DONE_EVENT));
        router.refresh();
      } else {
        const message = result?.status === "conflict"
          ? copy.packageChanged
          : result?.status === "inaccessible"
            ? copy.unavailable
            : result?.status === "invalid"
              ? copy.selectionInvalid
              : result?.status === "unauthenticated"
                ? copy.sessionExpired
                : copy.receiptFailed;
        if (result?.status === "conflict" || result?.status === "invalid") commandIds.current[item.transmittalId] = "";
        setMessageByTransmittal((current) => ({ ...current, [item.transmittalId]: message }));
        if (result?.status === "conflict") router.refresh();
      }
    } catch {
      setMessageByTransmittal((current) => ({ ...current, [item.transmittalId]: copy.requestFailed }));
    } finally {
      setPending(null);
    }
  }

  if (reviewers.status !== "ready") {
    return (
      <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status" className="text-muted-foreground text-sm">
        {copy.reviewersUnavailable}
      </p>
    );
  }

  if (reviewers.reviewers.length === 0) {
    return (
      <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status" className="text-muted-foreground text-sm">
        {copy.noReviewers}
      </p>
    );
  }

  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="space-y-4">
      {hasUnsavedChanges ? <p className="text-muted-foreground text-sm" role="status">{copy.unsavedReceiptAssignment}</p> : null}
      {inboxItems.map((item) => {
        const currentSelection = selected(item.transmittalId);
        const id = `receipt-${item.transmittalId}`;
        return (
          <Card key={item.transmittalId}>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-base">{item.issueNumber}</CardTitle>
                <Badge variant="secondary">{copy.receiptPending}</Badge>
              </div>
              <CardDescription>{interpolate(copy.sentAt, { date: formatDate(item.sentAt, locale, timeZone), version: item.sourceBusinessVersion })}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-md border p-3 text-sm">
                <p className="font-medium">{copy.includedDrawings}</p>
                <ul className="mt-2 space-y-1">
                  {item.includedRevisions.map((revision) => (
                    <li key={revision.revisionId} className="grid gap-2 rounded-md border p-3">
                      <div>
                        <span dir="auto">{copy.disciplines[revision.discipline as DesignDiscipline] ?? revision.discipline}</span> · <span dir="auto">{revision.revisionCode}</span>
                      </div>
                      <details className="text-muted-foreground text-xs">
                        <summary className="cursor-pointer">{copy.fileReference}</summary>
                        <code className="mt-1 block break-all" dir="ltr">{interpolate(copy.fileVersion, { id: revision.fileVersionId })}</code>
                      </details>
                      <TransmittalFilePreview projectId={projectId} transmittalId={item.transmittalId} fileVersionId={revision.fileVersionId} label={revision.revisionCode} locale={locale} copy={copy} />
                    </li>
                  ))}
                </ul>
                {item.coverLetterFileVersionId ? (
                  <div className="mt-2 grid gap-2 rounded-md border p-3">
                    <p className="text-muted-foreground text-sm">{copy.coverLetter}</p>
                    <details className="text-muted-foreground text-xs">
                      <summary className="cursor-pointer">{copy.fileReference}</summary>
                      <code className="mt-1 block break-all" dir="ltr">{interpolate(copy.fileVersion, { id: item.coverLetterFileVersionId })}</code>
                    </details>
                    <TransmittalFilePreview projectId={projectId} transmittalId={item.transmittalId} fileVersionId={item.coverLetterFileVersionId} label={copy.coverLetter} locale={locale} copy={copy} />
                  </div>
                ) : null}
              </div>
              <form className="space-y-3" onSubmit={(event) => submit(event, item)}>
                <fieldset className="space-y-2" disabled={pending === item.transmittalId}>
                  <legend className="text-sm font-medium">{copy.assignReviewers}</legend>
                  {reviewers.reviewers.map((reviewer) => (
                    <label key={reviewer.customerAccountId} className="flex items-center gap-2 text-sm" htmlFor={`${id}-${reviewer.customerAccountId}`}>
                      <Checkbox
                        id={`${id}-${reviewer.customerAccountId}`}
                        checked={currentSelection.includes(reviewer.customerAccountId)}
                        onCheckedChange={(checked) => setReviewerSelected(item.transmittalId, reviewer.customerAccountId, checked === true)}
                      />
                      <span>{reviewer.label}</span>
                    </label>
                  ))}
                </fieldset>
                <div className="flex flex-wrap items-center gap-3">
                  <Button type="submit" size="sm" disabled={pending === item.transmittalId || currentSelection.length === 0}>
                    {pending === item.transmittalId ? copy.recording : copy.recordAndAssign}
                  </Button>
                  <span className="text-muted-foreground text-xs">{copy.receiptTimeNote}</span>
                </div>
                {messageByTransmittal[item.transmittalId] ? (
                  <p className="text-muted-foreground text-sm" role="status" aria-live="polite">
                    {messageByTransmittal[item.transmittalId]}
                  </p>
                ) : null}
              </form>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

function formatDate(value: string, locale: DashboardLocale, timeZone: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  try {
    return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone }).format(date);
  } catch {
    return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(date);
  }
}
