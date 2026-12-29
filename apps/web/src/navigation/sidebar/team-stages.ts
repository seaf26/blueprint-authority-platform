import { type TeamCompanyType, yourTeamCopy } from "@/lib/i18n/your-team-copy";

import type { ProjectStageId } from "./project-route";

/** Set while the person has pressed "Show all stages"; the server reads it for the Home and Overview tiles. */
export const SHOW_ALL_STAGES_COOKIE = "ba_all_stages";
/** Sent after the team is saved, so the menu asks again. */
export const TEAM_SAVED_EVENT = "ba:team-saved";

/**
 * Spec 369 part 3 (owner decision 23 Dec 2026): the project menu shows a person only the stages their jobs on the
 * company's "Your team" page take part in. It hides links, never access: "Show all stages" brings the rest back.
 */
// The Your team page counts six stages; Handover is the contract's completion page, so it sits under Contract.
const STAGE_OF_LINE: readonly ProjectStageId[] = ["design", "tender", "contract", "site", "payments", "contract"];

export interface MyTeamJobs {
  company_type: TeamCompanyType;
  /** Absent on an older API; then nothing is hidden. */
  my_jobs?: readonly string[];
}

/** The stages this person's jobs take part in, or null when they have no job on a saved team (everything is shown). */
export function myStagesOf(teams: readonly MyTeamJobs[]): ProjectStageId[] | null {
  const stages = new Set<ProjectStageId>();
  let hasJob = false;
  for (const team of teams) {
    const words: Record<string, { lines: readonly (readonly [number, string])[] }> | undefined =
      yourTeamCopy.en.jobs[team.company_type];
    for (const job of team.my_jobs ?? []) {
      hasJob = true;
      for (const [line] of words?.[job]?.lines ?? []) {
        const stage = STAGE_OF_LINE[line];
        if (stage) stages.add(stage);
      }
    }
  }
  return hasJob && stages.size > 0 ? [...stages] : null;
}

/**
 * The stages to show. Overview and Records belong to everyone and the stage you are on always stays. Never empty: a
 * person whose jobs match none of the stages offered sees them all.
 */
export function onlyMyStages<T extends { id: ProjectStageId }>(
  stages: readonly T[],
  mine: readonly ProjectStageId[] | null,
  current?: ProjectStageId,
): T[] {
  if (mine === null) return [...stages];
  const kept = stages.filter(({ id }) => id === "overview" || id === "records" || id === current || mine.includes(id));
  return kept.length > 0 ? kept : [...stages];
}
