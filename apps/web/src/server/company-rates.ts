import "server-only";

import type { Buildup, BuildupList, OutputCheck, RateLibrary } from "@/lib/company/rates";
import type { WorkTree } from "@/lib/company/work-items";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

/** The company's private rate library and price build-ups (spec 346). Each read is null when it is not available. */
async function read<T>(handle: string, path: string, valid: (data: T) => boolean): Promise<T | null> {
  const result = await onboardingSessionRequest(handle, "GET", path);
  const data = result.status === "ok" ? (result.data as T | null) : null;
  return data && valid(data) ? data : null;
}

export const rateLibrary = (handle: string) =>
  read<RateLibrary>(handle, "/api/v1/company/rate-items", (data) => Array.isArray(data.items));

/** Spec 359: the Category → Subcategory tree (the starter set is copied in on first read). */
export const workCategories = (handle: string) =>
  read<WorkTree>(handle, "/api/v1/company/work-categories", (data) => Array.isArray(data.categories));

/** Spec 364: price build-ups are all costs, so the API closes them to a contractor's site people and document controllers. */
async function readPriced<T>(handle: string, path: string, valid: (data: T) => boolean): Promise<T | "closed" | null> {
  const result = await onboardingSessionRequest(handle, "GET", path);
  if (result.status === "failed" && result.code === "COSTS_HIDDEN") return "closed";
  const data = result.status === "ok" ? (result.data as T | null) : null;
  return data && valid(data) ? data : null;
}

export const priceBuildups = (handle: string) =>
  readPriced<BuildupList>(handle, "/api/v1/company/price-buildups", (data) => Array.isArray(data.buildups));

export const priceBuildup = (handle: string, buildupId: string) =>
  readPriced<Buildup>(handle, `/api/v1/company/price-buildups/${buildupId}`, (data) => Array.isArray(data.lines));

export const outputCheck = (handle: string, contractId: string | null) =>
  read<OutputCheck>(
    handle,
    `/api/v1/company/rate-items/output-check${contractId ? `?contractId=${encodeURIComponent(contractId)}` : ""}`,
    (data) => Array.isArray(data.contracts),
  );
