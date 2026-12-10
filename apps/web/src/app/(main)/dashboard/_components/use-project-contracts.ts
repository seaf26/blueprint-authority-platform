"use client";

import { useEffect, useState } from "react";

export type PlaceContract = { id: string; state: string };

// One read per project per visit; the place bar and the sidebar share it.
const cache = new Map<string, Promise<PlaceContract[] | null>>();

function load(projectId: string) {
  let pending = cache.get(projectId);
  if (!pending) {
    pending = fetch(`/api/projects/${encodeURIComponent(projectId)}/contracts`, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { data?: { contracts?: PlaceContract[] } } | null) =>
        Array.isArray(body?.data?.contracts) ? body.data.contracts : null,
      )
      .catch(() => null);
    cache.set(projectId, pending);
    // A failed read is tried again on the next page.
    void pending.then((value) => {
      if (value === null) cache.delete(projectId);
    });
  }
  return pending;
}

/** The project's contracts this person can see, in the API's order; `null` while loading or when it failed. */
export function useProjectContracts(projectId: string | undefined): PlaceContract[] | null {
  const [state, setState] = useState<{ projectId: string; contracts: PlaceContract[] | null } | null>(null);
  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;
    void load(projectId).then((contracts) => {
      if (!cancelled) setState({ projectId, contracts });
    });
    return () => {
      cancelled = true;
    };
  }, [projectId]);
  return state && state.projectId === projectId ? state.contracts : null;
}
