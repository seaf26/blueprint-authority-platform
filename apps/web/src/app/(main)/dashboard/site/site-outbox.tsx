"use client";

import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import { announceOutbox, OUTBOX_UPDATED, outboxStore, sendOutboxNow } from "@/lib/offline/client";
import { daysUntilWipe, type OutboxItem } from "@/lib/offline/outbox.mjs";

import { siteOutboxCopy } from "./site-outbox-copy";

type Copy = (typeof siteOutboxCopy)[DashboardLocale];

function statusLabel(item: OutboxItem, copy: Copy) {
  if (item.status === "waiting" && item.reason?.kind === "server") return copy.status.server;
  return item.status === "sent" ? "" : copy.status[item.status];
}

function reasonText(item: OutboxItem, copy: Copy) {
  if (item.reason?.kind !== "refused") return null;
  if (item.reason.code === "UNEXPECTED_ANSWER") return copy.reasons.unexpected;
  if (item.reason.httpStatus === 403 || item.reason.httpStatus === 404) return copy.reasons.access;
  if (item.reason.httpStatus === 409 || item.reason.httpStatus === 412) return copy.reasons.changed;
  return item.reason.message ? `${copy.reasons.rejected} ${item.reason.message}` : copy.reasons.rejected;
}

/**
 * Spec 347: site work kept on this phone, waiting for signal or refused by the server. Hidden when there is none.
 * "Saved on site at" is the phone's time; the server's arrival time stays the official one (owner decision 4).
 */
export function SiteOutboxList({ locale, timeZone }: { locale: DashboardLocale; timeZone: string }) {
  const copy = siteOutboxCopy[locale];
  const [items, setItems] = useState<OutboxItem[]>([]);
  const [daysLeft, setDaysLeft] = useState<number | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const store = outboxStore();
    if (!store) return;
    try {
      const all = await store.all();
      setItems(all.sort((a, b) => a.savedAt.localeCompare(b.savedAt)));
      setDaysLeft(all.length ? await daysUntilWipe({ store, now: () => new Date() }) : null);
    } catch {
      setItems([]);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const onUpdate = () => void refresh();
    window.addEventListener(OUTBOX_UPDATED, onUpdate);
    return () => window.removeEventListener(OUTBOX_UPDATED, onUpdate);
  }, [refresh]);

  async function retry(item: OutboxItem) {
    const store = outboxStore();
    if (!store) return;
    await store.put({ ...item, status: "waiting", reason: null, nextAttemptAt: new Date().toISOString() });
    await sendOutboxNow();
  }

  async function remove(id: string) {
    const store = outboxStore();
    if (!store) return;
    await store.delete(id);
    setConfirming(null);
    announceOutbox();
  }

  if (!items.length) return null;
  const direction = locale === "ar" ? "rtl" : "ltr";
  return (
    <Card lang={locale} dir={direction} aria-live="polite">
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>{copy.description}</CardDescription>
        {daysLeft !== null && daysLeft <= 2 ? (
          <p className="text-destructive text-sm" role="alert">
            {copy.wipeWarning.replace("{days}", String(daysLeft))}
          </p>
        ) : null}
      </CardHeader>
      <CardContent>
        <ul className="divide-y">
          {items.map((item) => {
            const reason = reasonText(item, copy);
            return (
              <li key={item.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <p className="font-medium">
                    {copy.kinds[item.kind] ?? item.kind}
                    {item.label ? <span className="text-muted-foreground font-normal"> · {item.label}</span> : null}
                  </p>
                  <p className="text-muted-foreground text-sm">
                    {copy.savedOnSite.replace("{when}", formatProjectDateTime(item.savedAt, locale, timeZone))}
                  </p>
                  <p className={item.status === "refused" ? "text-destructive text-sm" : "text-sm"}>
                    {statusLabel(item, copy)}
                  </p>
                  {reason ? <p className="text-sm">{reason}</p> : null}
                  {confirming === item.id ? <p className="text-sm">{copy.removeWarning}</p> : null}
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {confirming === item.id ? (
                    <>
                      <Button type="button" size="sm" variant="destructive" onClick={() => void remove(item.id)}>
                        {copy.confirmRemove}
                      </Button>
                      <Button type="button" size="sm" variant="outline" onClick={() => setConfirming(null)}>
                        {copy.cancel}
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button type="button" size="sm" variant="outline" onClick={() => void retry(item)}>
                        {item.status === "refused" ? copy.tryAgain : copy.sendNow}
                      </Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setConfirming(item.id)}>
                        {copy.remove}
                      </Button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
