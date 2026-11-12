"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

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

function csrfToken(): string | null {
  const value = document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1];
  if (!value) return null;
  try { return decodeURIComponent(value); } catch { return null; }
}

export function ProgrammeNotifications({
  projectId,
  locale,
  timeZone,
  items,
  available,
  copy,
}: {
  projectId: string;
  locale: "en" | "ar";
  timeZone: string;
  items: Notice[];
  available: boolean;
  copy: Copy;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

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
      const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/notifications/${encodeURIComponent(id)}/commands:read`, {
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
      const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/notifications/commands:read-all`, {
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
        {available && items.length === 0 ? <p className="text-sm text-muted-foreground">{copy.empty}</p> : null}
        {failed ? <p role="alert" className="text-sm text-destructive">{copy.failed}</p> : null}
        {available ? items.map((notice) => (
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
