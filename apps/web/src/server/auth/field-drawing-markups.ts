import "server-only";

import { getSessionCredentials, refreshTokens, rotateSession } from "./bff";
import { requestWithCurrentSession } from "./dashboard-data.mjs";

/** Spec 348: server-side calls for markups on a contract's field drawing. */

export type MarkupShape = {
  type: "pen" | "line" | "arrow" | "rect" | "cloud" | "text" | "pin" | "measure";
  points: Array<[number, number]>;
  color?: "red" | "blue" | "green" | "orange" | "black";
  width?: number;
  text?: string;
  number?: number;
};
export type FieldDrawingMarkup = {
  markupId: string;
  fileVersionId: string;
  page: number;
  state: "draft" | "shared";
  mine: boolean;
  ownCompany: boolean;
  shapes: MarkupShape[];
  replacesMarkupId: string | null;
  replacedByMarkupId: string | null;
  recordVersion: number;
  createdAt: string;
  sharedAt: string | null;
};
export type MarkupResult =
  | { status: "ready"; body: unknown; httpStatus: number }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "invalid" | "conflict" | "unavailable" };

function apiUrl(path: string) {
  const base = process.env.IDENTITY_API_BASE_URL;
  if (!base) throw new Error("IDENTITY_API_BASE_URL must be configured.");
  return new URL(path, base);
}

const dependencies = { getSessionCredentials, refreshTokens, rotateSession } as Parameters<
  typeof requestWithCurrentSession
>[1];

/** The API path for this drawing's markups, plus an optional suffix such as `/{id}/commands/share`. */
export function markupPath(contractId: string, shopDrawingId: string, suffix = "") {
  return `/api/v1/contracts/${encodeURIComponent(contractId)}/field-documents/${encodeURIComponent(shopDrawingId)}/markups${suffix}`;
}

/** One call to the markup API; JSON in, JSON out. The API decides every rule; this only carries the session. */
export async function callMarkupApi(
  handle: string,
  path: string,
  method: "GET" | "POST" | "PUT",
  body?: unknown,
): Promise<MarkupResult> {
  const result = await requestWithCurrentSession(handle, dependencies, (token) =>
    fetch(apiUrl(path), {
      method,
      cache: "no-store",
      redirect: "error",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
  if (result.status !== "response") return result;
  const response = result.response;
  if (response.status === 401) return { status: "unauthenticated" };
  if (response.status === 403) return { status: "denied" };
  if (response.status === 404) return { status: "inaccessible" };
  if (response.status === 409) return { status: "conflict" };
  if (response.status === 422) return { status: "invalid" };
  if (!response.ok) return { status: "unavailable" };
  const json = await response.json().catch(() => null);
  if (!json || typeof json !== "object" || !("data" in json)) return { status: "unavailable" };
  return { status: "ready", body: json.data, httpStatus: response.status };
}

/** Spec 348 phase 6: one binary call (a compare source's PDF); the response body is passed on as it is. */
export async function streamMarkupApi(
  handle: string,
  path: string,
): Promise<{ status: "ready"; response: Response } | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }> {
  const result = await requestWithCurrentSession(handle, dependencies, (token) =>
    fetch(apiUrl(path), {
      method: "GET",
      cache: "no-store",
      redirect: "error",
      headers: { Accept: "application/octet-stream", Authorization: `Bearer ${token}` },
    }),
  );
  if (result.status !== "response") return result as { status: "unauthenticated" | "unavailable" };
  const response = result.response;
  if (response.status === 401) return { status: "unauthenticated" };
  if (response.status === 403) return { status: "denied" };
  if (response.status === 404) return { status: "inaccessible" };
  if (!response.ok || !response.body) return { status: "unavailable" };
  return { status: "ready", response };
}
