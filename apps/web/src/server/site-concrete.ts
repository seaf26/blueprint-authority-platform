import "server-only";

import type { ConcreteView } from "@/lib/site/concrete";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

/** Poured concrete against the contract quantity (spec 343); null when the person cannot see it. */
export async function concreteView(handle: string, contractId: string): Promise<ConcreteView | null> {
  const result = await onboardingSessionRequest(handle, "GET", `/api/v1/contracts/${contractId}/site/concrete`);
  const data = result.status === "ok" ? (result.data as ConcreteView | null) : null;
  return data && Array.isArray(data.lines) && Array.isArray(data.pours) ? data : null;
}
