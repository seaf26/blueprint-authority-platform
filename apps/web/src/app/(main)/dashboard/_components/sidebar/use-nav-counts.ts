"use client";

import { useEffect, useState } from "react";

/** Sidebar badge numbers by item id. An item with no number gets no badge. */
export type NavCounts = Readonly<Record<string, number>>;

const NO_COUNTS: NavCounts = {};

/**
 * Counts for the open contract: risks still open or watched, inspections waiting in the queue.
 * Read once per contract and again every two minutes while the page is visible. A failed or refused read keeps
 * whatever was shown, and a list the person cannot read never gets a badge.
 */
export function useNavCounts(contractId: string | undefined): NavCounts {
  const [state, setState] = useState<{ contractId: string; counts: NavCounts } | null>(null);

  useEffect(() => {
    if (!contractId) return;
    let cancelled = false;
    const load = () => {
      if (document.visibilityState === "hidden") return;
      fetch(`/api/contracts/${encodeURIComponent(contractId)}/nav-counts`, { cache: "no-store" })
        .then((response) => (response.ok ? response.json() : null))
        .then((body: { data?: { risks?: number | null; inspections?: number | null } } | null) => {
          if (cancelled || !body?.data) return;
          const counts: Record<string, number> = {};
          if (typeof body.data.risks === "number") counts["site-risks"] = body.data.risks;
          if (typeof body.data.inspections === "number") counts["site-command-center"] = body.data.inspections;
          setState({ contractId, counts });
        })
        .catch(() => undefined);
    };
    load();
    const timer = window.setInterval(load, 120_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [contractId]);

  return state && state.contractId === contractId ? state.counts : NO_COUNTS;
}
