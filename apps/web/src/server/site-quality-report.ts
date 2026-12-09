import "server-only";

import type { QualityReport } from "@/lib/site/quality-report";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** The monthly quality report of a contract (spec 342); null when the month is bad or the person cannot see it. */
export async function qualityReport(handle: string, contractId: string, month: string): Promise<QualityReport | null> {
  if (!MONTH.test(month)) return null;
  const result = await onboardingSessionRequest(
    handle,
    "GET",
    `/api/v1/contracts/${contractId}/site/quality-report?month=${month}`,
  );
  const data = result.status === "ok" ? (result.data as QualityReport | null) : null;
  return data && Array.isArray(data.cubes) && data.month === month ? data : null;
}
