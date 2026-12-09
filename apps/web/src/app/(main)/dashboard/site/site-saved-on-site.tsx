"use client";

import { useEffect, useMemo, useState } from "react";

import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { type SavedOnSite, savedOnSiteText } from "./site-outbox-copy";

export type SavedOnSiteRecordType = "inspection-request" | "daily-report" | "ncr" | "ncr-response";
export type { SavedOnSite };

/**
 * Spec 347 phase 5: "saved on site at" for the given records, read 100 at a time. Records sent with signal have none.
 * A failure just shows nothing: the server's arrival time on the record stays the official time either way.
 */
export function useSavedOnSite(contractId: string, recordType: SavedOnSiteRecordType, recordIds: string[]) {
  const [times, setTimes] = useState<Map<string, SavedOnSite>>(new Map());
  const key = useMemo(() => [...new Set(recordIds)].sort().join(","), [recordIds]);
  useEffect(() => {
    const ids = key ? key.split(",") : [];
    if (!contractId || !ids.length) return;
    let alive = true;
    const chunks = Array.from({ length: Math.ceil(ids.length / 100) }, (_, index) =>
      ids.slice(index * 100, index * 100 + 100),
    );
    void Promise.all(
      chunks.map(async (chunk) => {
        const query = new URLSearchParams({ recordType, ids: chunk.join(",") });
        const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/site-saved-on-site?${query}`, {
          cache: "no-store",
        }).catch(() => null);
        const body = response?.ok ? await response.json().catch(() => null) : null;
        return Array.isArray(body?.items) ? (body.items as Array<SavedOnSite & { recordId: string }>) : [];
      }),
    ).then((lists) => {
      if (alive) setTimes(new Map(lists.flat().map((item) => [item.recordId, item])));
    });
    return () => {
      alive = false;
    };
  }, [contractId, recordType, key]);
  return times;
}

export function SavedOnSiteLine({
  time,
  locale,
  timeZone,
}: {
  time: SavedOnSite | undefined;
  locale: DashboardLocale;
  timeZone: string;
}) {
  if (!time) return null;
  return <p className="text-muted-foreground text-sm">{savedOnSiteText(time, locale, timeZone)}</p>;
}
