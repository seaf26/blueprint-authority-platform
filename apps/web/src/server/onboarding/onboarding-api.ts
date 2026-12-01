import { getSessionCredentials, refreshTokens, rotateSession } from "@/server/auth/bff";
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
  method: "GET" | "POST",
  path: string,
  body?: Record<string, unknown>,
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
      },
      body: body ? JSON.stringify(body) : undefined,
    }),
  );
  if (result.status === "unauthenticated") return { status: "unauthenticated", httpStatus: 401 };
  if (result.status === "unavailable") return { status: "unavailable", httpStatus: 502 };
  return parse(result.response);
}

export async function onboardingPublicRequest(path: string, body: Record<string, unknown>): Promise<OnboardingResult> {
  try {
    const response = await fetch(new URL(path, baseUrl()), {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return await parse(response);
  } catch {
    return { status: "unavailable", httpStatus: 502 };
  }
}
