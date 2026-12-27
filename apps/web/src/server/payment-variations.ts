import "server-only";

import type { VariationPayments } from "@/lib/payment-certificate-rows.mjs";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

/** The approved variations of one contract and their claims, with the reader's own session (spec 363, part 4). */
export async function variationPayments(handle: string, contractId: string): Promise<VariationPayments | null> {
  const result = await onboardingSessionRequest(
    handle,
    "GET",
    `/api/v1/contracts/${encodeURIComponent(contractId)}/payment-variations`,
  );
  return result.status === "ok" ? (result.data as VariationPayments) : null;
}
