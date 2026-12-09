import "server-only";

import type { RiskRegister } from "@/lib/site/risks";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

/** The contract's risk register (spec 344); null when the person cannot see it. */
export async function riskRegister(handle: string, contractId: string): Promise<RiskRegister | null> {
  const result = await onboardingSessionRequest(handle, "GET", `/api/v1/contracts/${contractId}/site/risks`);
  const data = result.status === "ok" ? (result.data as RiskRegister | null) : null;
  return data && Array.isArray(data.risks) && Array.isArray(data.people) ? data : null;
}
