import "server-only";

import type { PaymentRuleState } from "@/lib/payment-rule-changes.mjs";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

/** The payment rules of a contract and any new ones being agreed, with the reader's own session. */
export async function paymentRuleState(handle: string, contractId: string) {
  const result = await onboardingSessionRequest(
    handle,
    "GET",
    `/api/v1/contracts/${encodeURIComponent(contractId)}/payment-rules`,
  );
  if (result.status === "ok") return { status: "ready" as const, data: result.data as PaymentRuleState };
  return { status: result.status === "unauthenticated" ? ("unauthenticated" as const) : ("unavailable" as const) };
}
