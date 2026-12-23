"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type Notice = { id: string; code: "contract-programme-approved" | "contract-programme-returned"; targetPath: string; readAt: string | null; occurredAt: string };
type Copy = {
  title: string;
  description: string;
  approved: string;
  returned: string;
  empty: string;
  unavailable: string;
  markRead: string;
  markAllRead: string;
  updating: string;
  failed: string;
};

const UUID_BODY = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const UUID = new RegExp(`^${UUID_BODY}$`, "i");

function parseInboxEvent(raw: string, projectId: string, contractId: string): Notice[] | null {
  try {
    const payload = JSON.parse(raw);
    if (payload?.projectId !== projectId || !Array.isArray(payload.items) || payload.items.length > 100) return null;
    const targetPattern = new RegExp(`^/dashboard/projects/${projectId}/contracts/${contractId}/programme#programme-revision-${UUID_BODY}$`, "i");
    const items: Notice[] = [];
    for (const item of payload.items) {
      if (!item || typeof item !== "object" || !UUID.test(item.id ?? "") ||
          !["contract-programme-approved", "contract-programme-returned"].includes(item.code) ||
          !targetPattern.test(item.targetPath ?? "") || typeof item.occurredAt !== "string" ||
          !Number.isFinite(Date.parse(item.occurredAt)) ||
          (item.readAt !== null && (typeof item.readAt !== "string" || !Number.isFinite(Date.parse(item.readAt))))) return null;
      items.push({ id: item.id, code: item.code, targetPath: item.targetPath, readAt: item.readAt, occurredAt: item.occurredAt });
    }
    return items;
  } catch {
    return null;
  }
}

function csrfToken(): string | null {
  const value = document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1];
  if (!value) return null;
  try { return decodeURIComponent(value); } catch { return null; }
}

export function ProgrammeNotifications({
  projectId,
  contractId,
  locale,
  timeZone,
  items,
  available,
  copy,
}: {
  projectId: string;
  contractId: string;
  locale: "en" | "ar";
  timeZone: string;
  items: Notice[];
  available: boolean;
  copy: Copy;
}) {
  const router = useRouter();
  const [visibleItems, setVisibleItems] = useState(items);
  const revokedRef = useRef(false);
  const [pending, setPending] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!revokedRef.current) setVisibleItems(items);
  }, [items]);

  useEffect(() => {
    if (!available) return;
    revokedRef.current = false;
    const stream = new EventSource(`/api/projects/${encodeURIComponent(projectId)}/notifications/stream`);
    const onInbox = (event: MessageEvent<string>) => {
      if (revokedRef.current) return;
      const next = parseInboxEvent(event.data, projectId, contractId);
      if (next !== null) setVisibleItems(next);
    };
    const onAccessRevoked = () => {
      revokedRef.current = true;
      setVisibleItems([]);
      setPending(null);
      setFailed(false);
      stream.close();
    };
    stream.addEventListener("inbox", onInbox as EventListener);
    stream.addEventListener("access-revoked", onAccessRevoked);
    return () => stream.close();
  }, [available, contractId, projectId]);

  async function markRead(id: string) {
    if (pending) return;
    const csrf = csrfToken();
    if (!csrf) {
      setFailed(true);
      return;
    }
    setPending(id);
    setFailed(false);
    try {
      const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/notifications/${encodeURIComponent(id)}/read`, {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: "{}",
      });
      if (!response.ok || (await response.json().catch(() => null))?.status !== "ready") {
        setFailed(true);
        return;
      }
      router.refresh();
    } catch {
      setFailed(true);
    } finally {
      setPending(null);
    }
  }

  async function markAllRead() {
    if (pending) return;
    const csrf = csrfToken();
    if (!csrf) {
      setFailed(true);
      return;
    }
    setPending("all");
    setFailed(false);
    try {
      const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/notifications/read-all`, {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: "{}",
      });
      if (!response.ok || (await response.json().catch(() => null))?.status !== "ready") {
        setFailed(true);
        return;
      }
      router.refresh();
    } catch {
      setFailed(true);
    } finally {
      setPending(null);
    }
  }

  const formatter = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    dateStyle: "medium", timeStyle: "short", timeZone,
  });

  // Owner rule 10 Dec 2026: no empty boxes. Nothing waiting means no card.
  if ((!available || visibleItems.length === 0) && !failed) return null;
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle>{copy.title}</CardTitle>
            <CardDescription>{copy.description}</CardDescription>
          </div>
          {available && items.some((item) => item.readAt === null) ? (
            <Button type="button" size="sm" variant="outline" disabled={pending !== null} onClick={() => void markAllRead()}>
              {pending === "all" ? copy.updating : copy.markAllRead}
            </Button>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="space-y-3" aria-busy={pending !== null}>
        {pending !== null ? <p className="sr-only" role="status">{copy.updating}</p> : null}
        {!available ? <p role="status" className="text-sm text-muted-foreground">{copy.unavailable}</p> : null}
        {available && visibleItems.length === 0 ? <p className="text-sm text-muted-foreground">{copy.empty}</p> : null}
        {failed ? <p role="alert" className="text-sm text-destructive">{copy.failed}</p> : null}
        {available ? visibleItems.map((notice) => (
          <article key={notice.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3">
            <div className="space-y-1">
              <Link className="text-sm font-medium text-primary underline-offset-4 hover:underline" href={`/api/projects/${encodeURIComponent(projectId)}/notifications/${encodeURIComponent(notice.id)}/open`}>
                {notice.code === "contract-programme-approved" ? copy.approved : copy.returned}
              </Link>
              <time className="text-xs text-muted-foreground" dateTime={notice.occurredAt} dir="auto">
                {formatter.format(new Date(notice.occurredAt))}
              </time>
            </div>
            {notice.readAt === null ? (
              <Button type="button" size="sm" variant="outline" disabled={pending !== null} onClick={() => void markRead(notice.id)}>
                {pending === notice.id ? copy.updating : copy.markRead}
              </Button>
            ) : null}
          </article>
        )) : null}
      </CardContent>
    </Card>
  );
}
