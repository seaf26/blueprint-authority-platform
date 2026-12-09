import "server-only";

import type { ItpCompliance, ItpOverview, ItpPlan } from "@/lib/site/itp";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Reads behind the Inspection and Test Plan page (spec 341); null when the person cannot see the plan. */
export async function itpOverview(handle: string, contractId: string): Promise<ItpOverview | null> {
  const result = await onboardingSessionRequest(handle, "GET", `/api/v1/contracts/${contractId}/site/itp`);
  const data = result.status === "ok" ? (result.data as ItpOverview | null) : null;
  return data && Array.isArray(data.history) ? data : null;
}

export async function itpCompliance(handle: string, contractId: string): Promise<ItpCompliance | null> {
  const result = await onboardingSessionRequest(handle, "GET", `/api/v1/contracts/${contractId}/site/itp/compliance`);
  const data = result.status === "ok" ? (result.data as ItpCompliance | null) : null;
  return data && Array.isArray(data.lines) ? data : null;
}

export async function itpPlan(handle: string, contractId: string, planId: string): Promise<ItpPlan | null> {
  if (!UUID.test(planId)) return null;
  const result = await onboardingSessionRequest(handle, "GET", `/api/v1/contracts/${contractId}/site/itp/${planId}`);
  const data = result.status === "ok" ? (result.data as ItpPlan | null) : null;
  return data && Array.isArray(data.lines) ? data : null;
}
