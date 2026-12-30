import "server-only";

import type { PlannedContract, PlannedPage, StockOverview, StorePage } from "@/lib/company/stock";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

export type StockRead<T> = { status: "ready"; data: T } | { status: "inaccessible" } | { status: "unavailable" };

async function read<T>(handle: string, path: string, valid: (data: T) => boolean): Promise<StockRead<T>> {
  const result = await onboardingSessionRequest(handle, "GET", path);
  if (result.status === "ok") {
    const data = result.data as T | null;
    return data && valid(data) ? { status: "ready", data } : { status: "unavailable" };
  }
  return { status: result.httpStatus === 404 || result.httpStatus === 403 ? "inaccessible" : "unavailable" };
}

/** Spec 366: the company's own stores this person may see. "inaccessible" for everyone outside the company. */
export const stockOverview = (handle: string) =>
  read<StockOverview>(handle, "/api/v1/company/stock", (data) => Array.isArray(data.stores));

export const stockStore = (handle: string, storeId: string) =>
  read<StorePage>(handle, `/api/v1/company/stock/stores/${encodeURIComponent(storeId)}`, (data) =>
    Array.isArray(data.materials),
  );

/** Spec 381: the contracts whose BOQ items this person links or whose result they read. */
export const plannedContracts = (handle: string) =>
  read<{ contracts: PlannedContract[] }>(handle, "/api/v1/company/stock/planned-use", (data) =>
    Array.isArray(data.contracts),
  );

export const plannedUse = (handle: string, contractId: string) =>
  read<PlannedPage>(handle, `/api/v1/company/stock/planned-use/${encodeURIComponent(contractId)}`, (data) =>
    Array.isArray(data.items),
  );
