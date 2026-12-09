import "server-only";

import { getSessionCredentials, refreshTokens, rotateSession } from "./bff";
import { requestWithCurrentSession } from "./dashboard-data.mjs";

/** Spec 347 phase 5: server-side calls for "saved on site at" on site work sent from a phone's outbox. */

export const SAVED_ON_SITE_RECORD_TYPES = ["inspection-request", "daily-report", "ncr", "ncr-response"] as const;
export type SavedOnSiteRecordType = (typeof SAVED_ON_SITE_RECORD_TYPES)[number];
export type SavedOnSite = { recordId: string; savedOnSiteAt: string; arrivedAt: string };

type Failure = { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function apiUrl(path: string) {
  const base = process.env.IDENTITY_API_BASE_URL;
  if (!base) throw new Error("IDENTITY_API_BASE_URL must be configured.");
  return new URL(path, base);
}

const dependencies = { getSessionCredentials, refreshTokens, rotateSession } as Parameters<
  typeof requestWithCurrentSession
>[1];

function failure(status: number): Failure {
  if (status === 401) return { status: "unauthenticated" };
  if (status === 403) return { status: "denied" };
  if (status === 404) return { status: "inaccessible" };
  return { status: "unavailable" };
}

export async function recordSavedOnSite(
  handle: string,
  contractId: string,
  recordType: SavedOnSiteRecordType,
  recordId: string,
  savedOnSiteAt: string,
): Promise<Failure | { status: "ready"; savedOnSiteAt: string } | { status: "invalid" | "conflict" }> {
  const path = `/api/v1/contracts/${encodeURIComponent(contractId)}/site/saved-on-site/${recordType}/${encodeURIComponent(recordId)}`;
  const result = await requestWithCurrentSession(handle, dependencies, (token) =>
    fetch(apiUrl(path), {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ savedOnSiteAt }),
    }),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return failure(result.response.status);
  const data = (await result.response.json().catch(() => null))?.data;
  if (typeof data?.savedOnSiteAt !== "string") return { status: "unavailable" };
  return { status: "ready", savedOnSiteAt: data.savedOnSiteAt };
}

export async function listSavedOnSite(
  handle: string,
  contractId: string,
  recordType: SavedOnSiteRecordType,
  recordIds: string[],
): Promise<Failure | { status: "ready"; items: SavedOnSite[] }> {
  const query = new URLSearchParams({ recordType, ids: recordIds.join(",") });
  const path = `/api/v1/contracts/${encodeURIComponent(contractId)}/site/saved-on-site?${query.toString()}`;
  const result = await requestWithCurrentSession(handle, dependencies, (token) =>
    fetch(apiUrl(path), {
      method: "GET",
      cache: "no-store",
      redirect: "error",
      headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
    }),
  );
  if (result.status !== "response") return result;
  if (!result.response.ok) return failure(result.response.status);
  const data = (await result.response.json().catch(() => null))?.data;
  if (!Array.isArray(data)) return { status: "unavailable" };
  const items = data.filter(
    (item): item is SavedOnSite =>
      UUID.test(String(item?.recordId)) &&
      Number.isFinite(Date.parse(String(item?.savedOnSiteAt))) &&
      Number.isFinite(Date.parse(String(item?.arrivedAt))),
  );
  return { status: "ready", items };
}
