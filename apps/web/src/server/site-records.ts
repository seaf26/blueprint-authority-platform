import "server-only";

import type {
  DrawingRegisterItem,
  IrRegisterItem,
  MeetingItem,
  NcrItem,
  RfiItem,
  VoItem,
  VoWorkItem,
} from "@/lib/site/forms/record-papers";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

/**
 * Reads behind the printed AMC layouts of existing records. Each returns null when the person cannot see that list,
 * so the page simply leaves that section out.
 */

async function items<T>(handle: string, path: string): Promise<T[] | null> {
  const result = await onboardingSessionRequest(handle, "GET", path);
  if (result.status !== "ok") return null;
  const list = (result.data as { items?: unknown } | null)?.items;
  return Array.isArray(list) ? (list as T[]) : null;
}

export function inspectionRegister(handle: string, contractId: string) {
  return items<IrRegisterItem>(handle, `/api/v1/contracts/${contractId}/site/registers/inspection-requests`);
}

export function drawingRegister(handle: string, contractId: string) {
  return items<DrawingRegisterItem>(handle, `/api/v1/contracts/${contractId}/site/registers/shop-drawings`);
}

export function meetingRegister(handle: string, contractId: string) {
  return items<MeetingItem>(handle, `/api/v1/contracts/${contractId}/site/registers/meeting-minutes`);
}

/** Every manual NCR on the contract, oldest first, so the list position is its running number. */
export async function ncrRegister(handle: string, contractId: string): Promise<NcrItem[] | null> {
  const all: NcrItem[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 20; page += 1) {
    const query: string = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
    const result = await onboardingSessionRequest(handle, "GET", `/api/v1/contracts/${contractId}/site/ncrs${query}`);
    if (result.status !== "ok") return page === 0 ? null : all;
    const data = result.data as { items?: unknown; nextCursor?: unknown } | null;
    if (Array.isArray(data?.items)) all.push(...(data.items as NcrItem[]));
    cursor = typeof data?.nextCursor === "string" ? data.nextCursor : null;
    if (!cursor) break;
  }
  return all.sort((a, b) => a.issuedAt.localeCompare(b.issuedAt));
}

/** RFIs on the contract, oldest first, numbered in that order by the API. */
export function rfiRegister(handle: string, contractId: string) {
  return items<RfiItem>(handle, `/api/v1/contracts/${contractId}/site/registers/rfis`);
}

/** Variation orders on the contract in their list order, with the BOQ items they point at. */
export async function variationRegister(
  handle: string,
  contractId: string,
): Promise<{ items: VoItem[]; workItems: VoWorkItem[] } | null> {
  const result = await onboardingSessionRequest(handle, "GET", `/api/v1/contracts/${contractId}/variation-orders`);
  if (result.status !== "ok") return null;
  const data = result.data as { items?: unknown; workItems?: unknown } | null;
  if (!Array.isArray(data?.items)) return null;
  return {
    items: data.items as VoItem[],
    workItems: Array.isArray(data.workItems) ? (data.workItems as VoWorkItem[]) : [],
  };
}
