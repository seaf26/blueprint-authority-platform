import { parseMyContracts } from "@/app/(main)/dashboard/_home/my-contracts.mjs";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

/**
 * The time zone to show a project's times in (owner report 11 Dec 2026). The project's own setting comes from its
 * details when the person may read them; site staff who reach the project only through a contract role (the resident
 * engineer, site engineers, the contractor) cannot, so it then comes from their contract list. Universal time only
 * when neither is known.
 */
export async function projectTimeZone(
  handle: string | null | undefined,
  projectId: string | null | undefined,
  fromDetails: string | null | undefined,
): Promise<string> {
  if (fromDetails) return fromDetails;
  if (!handle || !projectId) return "UTC";
  const reached = await onboardingSessionRequest(handle, "GET", "/api/v1/contracts");
  if (reached.status !== "ok") return "UTC";
  return parseMyContracts(reached.data).find((row) => row.projectId === projectId)?.projectTimeZone ?? "UTC";
}
