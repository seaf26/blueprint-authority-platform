import { isDay } from "@/server/company-attendance";
import { isUuid } from "@/server/onboarding/route-helpers";

/** Spec 373: server paths for a contractor's daily-paid workers, or null when an address holds anything unexpected. */
export const WORKERS_PATH = "/api/v1/company/workers";

export type PlaceContext = { params: Promise<{ placeId: string }> };
export type WorkersDayContext = { params: Promise<{ placeId: string; day: string }> };

export const workersPlacePath = (placeId: string): string | null =>
  isUuid(placeId) ? `${WORKERS_PATH}/places/${placeId.toLowerCase()}` : null;

export const workersDayPath = (placeId: string, day: string): string | null =>
  isUuid(placeId) && isDay(day) ? `${workersPlacePath(placeId)}/days/${day}` : null;

export const workersWeekPath = (placeId: string, day: string): string | null =>
  (placeId === "all" || isUuid(placeId)) && isDay(day)
    ? `${WORKERS_PATH}/places/${placeId.toLowerCase()}/weeks/${day}`
    : null;
