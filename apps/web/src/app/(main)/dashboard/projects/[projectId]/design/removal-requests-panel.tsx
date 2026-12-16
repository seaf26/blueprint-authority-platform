"use client";

import { useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { drawingManageCopy, drawingManageError } from "@/lib/i18n/drawing-manage-copy";

// Owner decision 16 Dec 2026: delete requests wait for the consultant project director. The director approves or
// rejects them here; the designer who asked sees their own requests waiting.

export type RemovalRequest = {
  id: string;
  drawingNumber: string;
  title: string;
  recordVersion: number;
  requestedBy: string;
  reason: string;
  canDecide: boolean;
};

export function parseRemovalRequests(data: unknown): RemovalRequest[] {
  const list = (data as { requests?: unknown } | null)?.requests;
  if (!Array.isArray(list)) return [];
  const items: RemovalRequest[] = [];
  for (const raw of list) {
    const d = raw as Record<string, unknown>;
    const request = d.removal_request as { requested_by_label?: unknown; reason?: unknown } | null;
    if (
      typeof d.id !== "string" ||
      typeof d.drawing_number !== "string" ||
      !Number.isSafeInteger(d.record_version) ||
      !request
    )
      continue;
    items.push({
      id: d.id,
      drawingNumber: d.drawing_number,
      title: typeof d.title === "string" ? d.title : "",
      recordVersion: d.record_version as number,
      requestedBy: typeof request.requested_by_label === "string" ? request.requested_by_label : "—",
      reason: typeof request.reason === "string" ? request.reason : "",
      canDecide: d.can_decide_removal === true,
    });
  }
  return items;
}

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

export function RemovalRequestsPanel({
  projectId,
  locale,
  requests,
}: {
  projectId: string;
  locale: DashboardLocale;
  requests: RemovalRequest[];
}) {
  const t = drawingManageCopy[locale];
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  if (requests.length === 0) return null;
  const director = requests.some((item) => item.canDecide);

  async function decide(item: RemovalRequest, decision: "approve" | "reject") {
    const csrf = csrfToken();
    setBusy(item.id);
    setMessage(null);
    try {
      const response = await fetch(
        `/api/design/projects/${encodeURIComponent(projectId)}/drawings/${encodeURIComponent(item.id)}/decide-removal`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf ?? "" },
          body: JSON.stringify({ expected_record_version: item.recordVersion, decision }),
        },
      );
      const result = (await response.json()) as { status?: string; code?: string };
      if (result.status === "ok") {
        setMessage({
          kind: "ok",
          text: interpolate(decision === "approve" ? t.approved : t.rejected, { number: item.drawingNumber }),
        });
        router.refresh();
      } else {
        setMessage({ kind: "error", text: drawingManageError(t, result.code) });
      }
    } catch {
      setMessage({ kind: "error", text: t.errors.generic });
    } finally {
      setBusy(null);
    }
  }

  return (
    <section
      lang={locale}
      dir={locale === "ar" ? "rtl" : "ltr"}
      className="rounded-xl border border-warning/40 bg-warning-bg p-4"
    >
      <div className="flex items-start gap-3">
        <Trash2 aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-warning" />
        <div className="min-w-0 flex-1 space-y-3">
          <div className="space-y-1">
            <h2 className="font-semibold">{t.panelTitle}</h2>
            <p className="text-muted-foreground text-sm">{director ? t.panelDirector : t.panelOwn}</p>
          </div>
          <ul className="grid gap-2">
            {requests.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-3"
              >
                <div className="min-w-0 space-y-0.5">
                  <Link
                    className="font-medium text-sm underline-offset-4 hover:underline"
                    href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/drawings/${encodeURIComponent(item.id)}/revisions`}
                  >
                    <bdi dir="ltr">{item.drawingNumber}</bdi> · <bdi dir="auto">{item.title}</bdi>
                  </Link>
                  <p className="text-muted-foreground text-xs">
                    <bdi dir="auto">{interpolate(t.requestedBy, { name: item.requestedBy, reason: item.reason })}</bdi>
                  </p>
                </div>
                {item.canDecide ? (
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy !== null}
                      onClick={() => decide(item, "reject")}
                    >
                      {t.reject}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      disabled={busy !== null}
                      onClick={() => decide(item, "approve")}
                    >
                      {t.approve}
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
          {message ? (
            <p
              role={message.kind === "error" ? "alert" : "status"}
              className={message.kind === "error" ? "text-destructive text-sm" : "text-sm"}
            >
              {message.text}
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
}
