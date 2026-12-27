import { getSessionCredentials, refreshTokens, rotateSession } from "@/server/auth/bff";
import { clientAddressHeaders } from "@/server/auth/client-address";
import { requestWithCurrentSession } from "@/server/auth/dashboard-data.mjs";

/**
 * Server-side access to the company onboarding API. Browser code never receives a token: signed-in calls
 * use the session handle (refreshing tokens as other BFF reads do) and the public steps carry no credentials.
 * Only the documented `data` and a stable error code are passed back to the browser.
 */
export type OnboardingResult =
  | { status: "ok"; httpStatus: number; data: unknown }
  | { status: "failed"; httpStatus: number; code: string }
  | { status: "unauthenticated" | "unavailable"; httpStatus: 401 | 502 };

function baseUrl(): string {
  const value = process.env.IDENTITY_API_BASE_URL;
  if (!value) throw new Error("IDENTITY_API_BASE_URL must be configured.");
  return value;
}

async function parse(response: Response): Promise<OnboardingResult> {
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  const record = (body !== null && typeof body === "object" ? body : {}) as { data?: unknown; error?: { code?: unknown } };
  if (response.ok) return { status: "ok", httpStatus: response.status, data: record.data ?? null };
  if (response.status === 401) return { status: "unauthenticated", httpStatus: 401 };
  const code = typeof record.error?.code === "string" ? record.error.code : "REQUEST_FAILED";
  return { status: "failed", httpStatus: response.status === 429 ? 429 : response.status, code };
}

export async function onboardingSessionRequest(
  handle: string,
  method: "GET" | "POST" | "PUT",
  path: string,
  body?: Record<string, unknown>,
  extraHeaders: Record<string, string> = {},
): Promise<OnboardingResult> {
  let url: URL;
  try {
    url = new URL(path, baseUrl());
  } catch {
    return { status: "unavailable", httpStatus: 502 };
  }
  const result = await requestWithCurrentSession(handle, { getSessionCredentials, refreshTokens, rotateSession }, (accessToken) =>
    fetch(url, {
      method,
      cache: "no-store",
      redirect: "error",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${accessToken}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...extraHeaders,
      },
      body: body ? JSON.stringify(body) : undefined,
    }),
  );
  if (result.status === "unauthenticated") return { status: "unauthenticated", httpStatus: 401 };
  if (result.status === "unavailable") return { status: "unavailable", httpStatus: 502 };
  return parse(result.response);
}

export async function onboardingPublicRequest(path: string, body: Record<string, unknown>, address: string | null = null): Promise<OnboardingResult> {
  try {
    const response = await fetch(new URL(path, baseUrl()), {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      headers: { Accept: "application/json", "Content-Type": "application/json", ...clientAddressHeaders(address) },
      body: JSON.stringify(body),
    });
    return await parse(response);
  } catch {
    return { status: "unavailable", httpStatus: 502 };
  }
}

/**
 * Streams one exact file from the API to the browser for a signed-in session. Only the content headers the browser needs are
 * forwarded; the response is never cached.
 */
export async function onboardingSessionDownload(handle: string, path: string): Promise<Response> {
  let url: URL;
  try {
    url = new URL(path, baseUrl());
  } catch {
    return Response.json({ status: "unavailable" }, { status: 502 });
  }
  const result = await requestWithCurrentSession(handle, { getSessionCredentials, refreshTokens, rotateSession }, (accessToken) =>
    fetch(url, { method: "GET", cache: "no-store", redirect: "error", headers: { Authorization: `Bearer ${accessToken}` } }),
  );
  if (result.status === "unauthenticated") return Response.json({ status: "unauthenticated" }, { status: 401 });
  if (result.status === "unavailable") return Response.json({ status: "unavailable" }, { status: 502 });
  if (!result.response.ok) return Response.json({ status: "failed" }, { status: result.response.status === 404 || result.response.status === 403 ? result.response.status : 502 });
  const headers = new Headers({ "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff" });
  for (const name of ["content-type", "content-disposition", "content-length"]) {
    const value = result.response.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(result.response.body, { status: 200, headers });
}

/** Sends one multipart form (for example a document upload plus fields) for a signed-in session. */
export async function onboardingSessionMultipart(
  handle: string,
  path: string,
  form: FormData,
  extraHeaders: Record<string, string> = {},
): Promise<OnboardingResult> {
  let url: URL;
  try {
    url = new URL(path, baseUrl());
  } catch {
    return { status: "unavailable", httpStatus: 502 };
  }
  const result = await requestWithCurrentSession(handle, { getSessionCredentials, refreshTokens, rotateSession }, (accessToken) =>
    fetch(url, { method: "POST", cache: "no-store", redirect: "error", headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}`, ...extraHeaders }, body: form }),
  );
  if (result.status === "unauthenticated") return { status: "unauthenticated", httpStatus: 401 };
  if (result.status === "unavailable") return { status: "unavailable", httpStatus: 502 };
  return parse(result.response);
}
