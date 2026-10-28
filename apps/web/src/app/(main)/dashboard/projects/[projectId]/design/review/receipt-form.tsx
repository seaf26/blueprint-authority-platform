"use client";

import { useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DesignReceiptInboxItem, EligibleDesignReviewersResult } from "@/server/auth/dashboard-data.mjs";

type Props = {
  projectId: string;
  inboxItems: DesignReceiptInboxItem[];
  reviewers: EligibleDesignReviewersResult;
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

export function ReceiptForm({ projectId, inboxItems, reviewers }: Props) {
  const router = useRouter();
  const [selectedByTransmittal, setSelectedByTransmittal] = useState<Record<string, string[]>>({});
  const [pending, setPending] = useState<string | null>(null);
  const [messageByTransmittal, setMessageByTransmittal] = useState<Record<string, string>>({});
  const commandIds = useRef<Record<string, string>>({});

  function selected(transmittalId: string): string[] {
    return selectedByTransmittal[transmittalId] ?? [];
  }

  function setReviewerSelected(transmittalId: string, customerAccountId: string, checked: boolean) {
    commandIds.current[transmittalId] = "";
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
      setMessageByTransmittal((current) => ({ ...current, [item.transmittalId]: "Refresh the page to restore the secure session." }));
      return;
    }
    if (reviewersForReceipt.length === 0) {
      setMessageByTransmittal((current) => ({ ...current, [item.transmittalId]: "Choose at least one eligible reviewer." }));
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
        setMessageByTransmittal((current) => ({ ...current, [item.transmittalId]: "Receipt recorded using server time; the package remains under review." }));
        router.refresh();
      } else {
        const message = result?.status === "conflict"
          ? "This package changed or was already received. Refresh to load its current status."
          : result?.status === "inaccessible"
            ? "This package is unavailable to your current access."
            : result?.status === "invalid"
              ? "The selected reviewers or request are no longer valid. Refresh the page and try again."
              : result?.status === "unauthenticated"
                ? "Your session expired. Sign in again before recording receipt."
                : "Receipt could not be recorded. Try again with the same selection.";
        if (result?.status === "conflict" || result?.status === "invalid") commandIds.current[item.transmittalId] = "";
        setMessageByTransmittal((current) => ({ ...current, [item.transmittalId]: message }));
        if (result?.status === "conflict") router.refresh();
      }
    } catch {
      setMessageByTransmittal((current) => ({ ...current, [item.transmittalId]: "The receipt request could not reach the server. Retry to use the same command safely." }));
    } finally {
      setPending(null);
    }
  }

  if (reviewers.status !== "ready") {
    return (
      <p role="status" className="text-muted-foreground text-sm">
        Eligible reviewers could not be loaded for your current account. Refresh or ask a project administrator to check access.
      </p>
    );
  }

  if (reviewers.reviewers.length === 0) {
    return (
      <p role="status" className="text-muted-foreground text-sm">
        No other active Owner Technical Reviewer has current Design access for this project. A reviewer must be assigned before receipt.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {inboxItems.map((item) => {
        const currentSelection = selected(item.transmittalId);
        const id = `receipt-${item.transmittalId}`;
        return (
          <Card key={item.transmittalId}>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-base">{item.issueNumber}</CardTitle>
                <Badge variant="secondary">Awaiting receipt</Badge>
              </div>
              <CardDescription>Sent {new Date(item.sentAt).toLocaleString()} · Package version {item.sourceBusinessVersion}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-md border p-3 text-sm">
                <p className="font-medium">Included drawing versions</p>
                <ul className="mt-2 space-y-1">
                  {item.includedRevisions.map((revision) => (
                    <li key={revision.revisionId} className="break-all">
                      {revision.discipline.replaceAll("-", " ")} · {revision.revisionCode} · File version {revision.fileVersionId}
                    </li>
                  ))}
                </ul>
                <p className="text-muted-foreground mt-2 break-all text-xs">Cover letter version {item.coverLetterFileVersionId}</p>
              </div>
              <form className="space-y-3" onSubmit={(event) => submit(event, item)}>
                <fieldset className="space-y-2" disabled={pending === item.transmittalId}>
                  <legend className="text-sm font-medium">Assign Owner Technical Reviewers</legend>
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
                    {pending === item.transmittalId ? "Recording…" : "Record receipt and assign"}
                  </Button>
                  <span className="text-muted-foreground text-xs">Receipt time is recorded by the server. Review remains pending.</span>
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
