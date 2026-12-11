"use client";

import { useEffect, useState } from "react";

// One read per tender per visit (UX plan step 3); a failed read is tried again on the next page.
const cache = new Map<string, Promise<string[] | null>>();

function load(tenderId: string) {
  let pending = cache.get(tenderId);
  if (!pending) {
    pending = fetch(`/api/tenders/${encodeURIComponent(tenderId)}/menu`, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { data?: { pages?: unknown } } | null) =>
        Array.isArray(body?.data?.pages)
          ? body.data.pages.filter((page): page is string => typeof page === "string")
          : null,
      )
      .catch(() => null);
    cache.set(tenderId, pending);
    void pending.then((value) => {
      if (value === null) cache.delete(tenderId);
    });
  }
  return pending;
}

/** The tender pages this person may open; empty while loading, when it failed, or with no tender. */
export function useTenderMenu(tenderId: string | undefined): readonly string[] {
  const [state, setState] = useState<{ tenderId: string; pages: string[] } | null>(null);
  useEffect(() => {
    if (!tenderId) return;
    let cancelled = false;
    void load(tenderId).then((pages) => {
      if (!cancelled) setState({ tenderId, pages: pages ?? [] });
    });
    return () => {
      cancelled = true;
    };
  }, [tenderId]);
  return state && state.tenderId === tenderId ? state.pages : EMPTY;
}

const EMPTY: readonly string[] = [];
