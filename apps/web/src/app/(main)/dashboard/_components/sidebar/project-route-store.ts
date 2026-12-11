"use client";

import { useSyncExternalStore } from "react";

import type { ProjectRouteStage } from "@/navigation/sidebar/project-route";

/**
 * The open project's stages and pages as the side menu shows them, shared with the header search (UX plan step 3:
 * "search finds every page the person may use"). The menu publishes; search reads. Empty with no project open.
 */
let current: readonly ProjectRouteStage[] = [];
const listeners = new Set<() => void>();

export function publishProjectRoute(stages: readonly ProjectRouteStage[]) {
  current = stages;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const EMPTY: readonly ProjectRouteStage[] = [];

export function useProjectRoute(): readonly ProjectRouteStage[] {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => EMPTY,
  );
}
