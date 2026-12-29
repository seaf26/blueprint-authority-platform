"use client";

import { useEffect, useState } from "react";

import { useRouter } from "next/navigation";

import type { ProjectStageId } from "@/navigation/sidebar/project-route";
import {
  type MyTeamJobs,
  myStagesOf,
  SHOW_ALL_STAGES_COOKIE,
  TEAM_SAVED_EVENT,
} from "@/navigation/sidebar/team-stages";

function ask(): Promise<ProjectStageId[] | null> {
  return fetch("/api/company/team", { cache: "no-store" })
    .then((response) => (response.ok ? response.json() : null))
    .then((body: { data?: { teams?: MyTeamJobs[] } } | null) => myStagesOf(body?.data?.teams ?? []))
    .catch(() => null);
}

/**
 * Spec 369 part 3: the stages the signed-in person's team jobs take part in. `mine` is null while unknown, when the
 * company has not saved a team, or when the person has no job on it; then the menu shows every stage as before.
 */
export function useMyTeamStages(enabled: boolean) {
  const [mine, setMine] = useState<ProjectStageId[] | null>(null);
  const [showAll, setShowAll] = useState(false);

  const router = useRouter();

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setShowAll(document.cookie.split("; ").includes(`${SHOW_ALL_STAGES_COOKIE}=1`));
    const load = () =>
      void ask().then((stages) => {
        if (!cancelled) setMine(stages);
      });
    load();
    window.addEventListener(TEAM_SAVED_EVENT, load);
    return () => {
      cancelled = true;
      window.removeEventListener(TEAM_SAVED_EVENT, load);
    };
  }, [enabled]);

  const toggle = () => {
    const next = !showAll;
    // biome-ignore lint/suspicious/noDocumentCookie: a plain preference cookie the server reads for the tiles.
    document.cookie = `${SHOW_ALL_STAGES_COOKIE}=${next ? "1" : "0"}; path=/; max-age=31536000; samesite=lax`;
    setShowAll(next);
    // The Home and Overview tiles are drawn on the server, so draw them again.
    router.refresh();
  };

  return { mine: enabled ? mine : null, showAll, toggle };
}
