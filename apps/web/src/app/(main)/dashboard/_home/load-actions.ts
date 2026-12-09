import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { type ActivityItem, parseActivityLog } from "../projects/[projectId]/activity/activity-log.mjs";
import { FAN_OUT_PROJECTS, type HomeProject } from "./load-shared";
import { mergeActions } from "./morning-brief.mjs";

export type HomeAction = ActivityItem & { readonly projectId: string; readonly projectLabel: string };
export type HomeActions = { readonly status: "ready" | "unavailable"; readonly items: readonly HomeAction[] };

/** Newest-first own actions kept for Home: enough for the 7-day chart (one API page per project) and the short list. */
const KEEP = 200;

/**
 * The person's own recent actions on their first projects, from each project's activity log with actor=me.
 * A project whose log is closed to them adds nothing; only when every read fails is the list called unavailable.
 */
export async function loadMyActions(handle: string, projects: readonly HomeProject[]): Promise<HomeActions> {
  const picked = projects.slice(0, FAN_OUT_PROJECTS);
  if (picked.length === 0) return { status: "ready", items: [] };
  const results = await Promise.all(
    picked.map(async (project) => {
      const result = await onboardingSessionRequest(
        handle,
        "GET",
        `/api/v1/projects/${encodeURIComponent(project.id)}/activity?actor=me`,
      );
      if (result.status !== "ok") return { ok: result.status === "failed" && result.httpStatus === 404, items: [] };
      const log = parseActivityLog(result.data);
      if (!log || log.projectId !== project.id) return { ok: false, items: [] };
      return {
        ok: true,
        items: log.items.map((item) => ({ ...item, projectId: project.id, projectLabel: project.label })),
      };
    }),
  );
  if (results.every((result) => !result.ok)) return { status: "unavailable", items: [] };
  return {
    status: "ready",
    items: mergeActions(
      results.map((result) => result.items),
      KEEP,
    ),
  };
}
