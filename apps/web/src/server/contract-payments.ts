import "server-only";

import type { ContractPayments } from "@/lib/contract-payments.mjs";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

/** The advance and settlements of one contract with the reader's own session; amounts only when their role sees them. */
export async function contractPayments(handle: string, contractId: string) {
  const result = await onboardingSessionRequest(
    handle,
    "GET",
    `/api/v1/contracts/${encodeURIComponent(contractId)}/contract-payments`,
  );
  if (result.status === "ok") return { status: "ready" as const, data: result.data as ContractPayments };
  return { status: result.status === "unauthenticated" ? ("unauthenticated" as const) : ("unavailable" as const) };
}
