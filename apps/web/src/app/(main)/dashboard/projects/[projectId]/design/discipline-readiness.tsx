"use client";

import { useRef, useState, useTransition } from "react";

import { useRouter } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  commandForUnfreezeIntent,
  isTerminalUnfreezeResponse,
  unfreezeIntent,
} from "@/lib/design-unfreeze-retry.mjs";
import type { ProjectDesignTenderReadinessResult } from "@/server/auth/dashboard-data.mjs";

const LABELS: Record<string, string> = {
  architectural: "Architectural",
  structural: "Structural",
  mep: "MEP",
  "low-current": "Low Current",
  civil: "Civil",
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

export function DisciplineReadiness({
  projectId,
  result,
}: {
  projectId: string;
  result: ProjectDesignTenderReadinessResult;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const unfreezeCommand = useRef<{ intent: string; commandId: string } | null>(null);
  const [blockers, setBlockers] = useState<
    Array<{ type: string; drawingId: string; drawingNumber: string; commentId?: string; status: string }>
  >([]);

  async function freeze(discipline: string, recordId: string, businessVersion: number, concurrencyVersion: number) {
    if (
      !window.confirm(`Freeze ${LABELS[discipline]}? New drawings and revisions will be blocked for this discipline.`)
    )
      return;
    const csrf = csrfToken();
    if (!csrf) {
      setMessage("Refresh the page to restore the secure session.");
      return;
    }
    setMessage(null);
    setBlockers([]);
    startTransition(async () => {
      try {
        const response = await fetch(
          `/api/design/projects/${encodeURIComponent(projectId)}/disciplines/${encodeURIComponent(discipline)}/freeze`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
            body: JSON.stringify({
              record_id: recordId,
              business_version: businessVersion,
              concurrency_version: concurrencyVersion,
            }),
          },
        );
        const body = await response.json().catch(() => null);
        if (response.status === 201 && body?.status === "frozen") {
          setMessage(`${LABELS[discipline]} is frozen.`);
          router.refresh();
        } else if (body?.status === "blocked") {
          setMessage(`Cannot freeze ${LABELS[discipline]} until these items are resolved:`);
          const items = Array.isArray(body.blockers) ? body.blockers : [];
          setBlockers(
            items.filter(
              (
                item: unknown,
              ): item is {
                type: string;
                drawingId: string;
                drawingNumber: string;
                commentId?: string;
                status: string;
              } =>
                !!item &&
                typeof item === "object" &&
                "type" in item &&
                typeof item.type === "string" &&
                "drawingNumber" in item &&
                typeof item.drawingNumber === "string" &&
                "drawingId" in item &&
                typeof item.drawingId === "string" &&
                "status" in item &&
                typeof item.status === "string",
            ),
          );
        } else if (response.status === 422) {
          setMessage("The freeze request was invalid. Refresh and try again.");
        } else if (response.status === 409) {
          setMessage("The package changed or is already frozen. Refresh the page before trying again.");
          router.refresh();
        } else if (response.status === 401) {
          setMessage("Your session expired. Sign in again to continue.");
        } else if (response.status === 403 || response.status === 404) {
          setMessage("This freeze action is not available for your current project access.");
        } else {
          setMessage("The freeze request could not be completed. Try again later.");
        }
      } catch {
        setMessage("The freeze request could not reach the server. Try again later.");
      }
    });
  }

  async function unfreeze(discipline: string, recordId: string, businessVersion: number, concurrencyVersion: number) {
    const reason = window.prompt(`Why must ${LABELS[discipline]} be reopened? This reason is recorded in the decision history.`);
    if (reason === null) return;
    if (reason.trim().length === 0 || reason.length > 2000) {
      setMessage("A non-empty reason of up to 2,000 characters is required to reopen a package.");
      return;
    }
    const csrf = csrfToken();
    if (!csrf) {
      setMessage("Refresh the page to restore the secure session.");
      return;
    }
    setMessage(null);
    setBlockers([]);
    const intent = unfreezeIntent({
      projectId,
      discipline,
      recordId,
      businessVersion,
      concurrencyVersion,
      reason: reason.trim(),
    });
    const command = commandForUnfreezeIntent(unfreezeCommand.current, intent);
    unfreezeCommand.current = command;
    startTransition(async () => {
      try {
        const response = await fetch(
          `/api/design/projects/${encodeURIComponent(projectId)}/disciplines/${encodeURIComponent(discipline)}/unfreeze`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
            body: JSON.stringify({
              record_id: recordId,
              business_version: businessVersion,
              concurrency_version: concurrencyVersion,
              reason: reason.trim(),
              command_id: command.commandId,
            }),
          },
        );
        const body = await response.json().catch(() => null);
        if (isTerminalUnfreezeResponse(response.status) && unfreezeCommand.current?.commandId === command.commandId)
          unfreezeCommand.current = null;
        if (response.status === 201 && body?.status === "unfrozen") {
          setMessage(`${LABELS[discipline]} has been reopened. Tender readiness is now refreshed.`);
          router.refresh();
        } else if (response.status === 422) {
          setMessage("The unfreeze request was invalid. Refresh and try again.");
        } else if (response.status === 409) {
          setMessage("The package changed or is no longer frozen. Refresh the page before trying again.");
          router.refresh();
        } else if (response.status === 401) {
          setMessage("Your session expired. Sign in again to continue.");
        } else if (response.status === 403 || response.status === 404) {
          setMessage("This unfreeze action is not available for your current project access.");
        } else {
          setMessage("The unfreeze request could not be completed. Try again later.");
        }
      } catch {
        setMessage("The unfreeze request could not reach the server. Try again later.");
      }
    });
  }

  function readinessContent() {
    if (result.status === "inaccessible") {
      return (
        <p className="text-muted-foreground text-sm">
          Readiness is shown only to users with access across all five Design disciplines.
        </p>
      );
    }
    if (result.status !== "ready") {
      return (
        <p role="status" className="text-muted-foreground text-sm">
          Design readiness could not be loaded. Refresh the page to try again.
        </p>
      );
    }

    return (
      <>
        <p className="text-sm" role="status">
          {result.ready
            ? "All five packages are frozen and match the current drawing register."
            : `${result.missing.length} discipline package${result.missing.length === 1 ? " is" : "s are"} not ready.`}
        </p>
        <ul className="divide-y rounded-md border">
          {result.packages.map((item) => {
            const canFreeze = result.freezeAllowedDisciplines.includes(item.discipline);
            const canUnfreeze = result.unfreezeAllowedDisciplines.includes(item.discipline);
            const frozen = item.state === "frozen" && !result.missing.includes(item.discipline);
            const stale = item.state === "frozen" && result.missing.includes(item.discipline);
            let statusLabel = "Open";
            if (frozen) statusLabel = "Frozen";
            else if (stale) statusLabel = "Needs review";
            else if (item.state === null) statusLabel = "Not configured";

            return (
              <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3" key={item.discipline}>
                <div className="flex items-center gap-3">
                  <span className="font-medium">{LABELS[item.discipline]}</span>
                  <Badge variant={frozen ? "default" : "secondary"}>{statusLabel}</Badge>
                </div>
                {!frozen &&
                canFreeze &&
                item.recordId !== null &&
                item.businessVersion !== null &&
                item.concurrencyVersion !== null ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={pending}
                    onClick={() => {
                      if (item.recordId === null || item.businessVersion === null || item.concurrencyVersion === null)
                        return;
                      void freeze(item.discipline, item.recordId, item.businessVersion, item.concurrencyVersion);
                    }}
                  >
                    {pending ? "Working…" : "Freeze package"}
                  </Button>
                ) : null}
                {frozen && canUnfreeze && item.recordId !== null && item.businessVersion !== null && item.concurrencyVersion !== null ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={pending}
                    onClick={() => {
                      if (item.recordId === null || item.businessVersion === null || item.concurrencyVersion === null)
                        return;
                      void unfreeze(item.discipline, item.recordId, item.businessVersion, item.concurrencyVersion);
                    }}
                  >
                    {pending ? "Working…" : "Reopen package"}
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      </>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Design readiness</CardTitle>
        <CardDescription>All five discipline packages must be frozen before a tender can proceed.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {readinessContent()}
        {message ? (
          <p role="status" aria-live="polite" className="text-sm">
            {message}
          </p>
        ) : null}
        {blockers.length > 0 ? (
          <ul className="list-disc space-y-1 pl-5 text-sm" aria-label="Freeze blockers">
            {blockers.map((blocker) => (
              <li key={`${blocker.drawingId}-${blocker.commentId ?? blocker.type}`}>
                {blocker.drawingNumber}:{" "}
                {blocker.type === "drawing-not-approved"
                  ? `latest revision is ${blocker.status}`
                  : `Major comment is ${blocker.status}`}
              </li>
            ))}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}
