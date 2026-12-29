import { cookies } from "next/headers";

import type { ProjectStageId } from "@/navigation/sidebar/project-route";
import { type MyTeamJobs, myStagesOf, SHOW_ALL_STAGES_COOKIE } from "@/navigation/sidebar/team-stages";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

/** Spec 369 part 3: the stages to offer this person as tiles, matching their side menu; null means every stage. */
export async function myTeamStages(handle: string): Promise<ProjectStageId[] | null> {
  if ((await cookies()).get(SHOW_ALL_STAGES_COOKIE)?.value === "1") return null;
  const result = await onboardingSessionRequest(handle, "GET", "/api/v1/company/team");
  return result.status === "ok" ? myStagesOf((result.data as { teams?: MyTeamJobs[] }).teams ?? []) : null;
}
