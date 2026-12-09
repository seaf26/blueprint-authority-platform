import "server-only";

import type { Buildup, BuildupList, OutputCheck, RateLibrary } from "@/lib/company/rates";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

/** The company's private rate library and price build-ups (spec 346). Each read is null when it is not available. */
async function read<T>(handle: string, path: string, valid: (data: T) => boolean): Promise<T | null> {
  const result = await onboardingSessionRequest(handle, "GET", path);
  const data = result.status === "ok" ? (result.data as T | null) : null;
  return data && valid(data) ? data : null;
}

export const rateLibrary = (handle: string) =>
  read<RateLibrary>(handle, "/api/v1/company/rate-items", (data) => Array.isArray(data.items));

export const priceBuildups = (handle: string) =>
  read<BuildupList>(handle, "/api/v1/company/price-buildups", (data) => Array.isArray(data.buildups));

export const priceBuildup = (handle: string, buildupId: string) =>
  read<Buildup>(handle, `/api/v1/company/price-buildups/${buildupId}`, (data) => Array.isArray(data.lines));

export const outputCheck = (handle: string, contractId: string | null) =>
  read<OutputCheck>(
    handle,
    `/api/v1/company/rate-items/output-check${contractId ? `?contractId=${encodeURIComponent(contractId)}` : ""}`,
    (data) => Array.isArray(data.contracts),
  );
