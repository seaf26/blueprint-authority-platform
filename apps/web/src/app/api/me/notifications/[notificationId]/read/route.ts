import { NextResponse } from "next/server";

import { readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE } from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

const NO_STORE = { "Cache-Control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request, { params }: { params: Promise<{ notificationId: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403, headers: NO_STORE });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401, headers: NO_STORE });
  const { notificationId } = await params;
  if (!UUID.test(notificationId))
    return NextResponse.json({ status: "inaccessible" }, { status: 404, headers: NO_STORE });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).length !== 0)
    return NextResponse.json({ status: "invalid" }, { status: 422, headers: NO_STORE });
  const result = await onboardingSessionRequest(
    handle,
    "POST",
    `/api/v1/me/notifications/${encodeURIComponent(notificationId)}/commands:read`,
    {},
  );
  if (result.status === "unauthenticated")
    return NextResponse.json({ status: "unauthenticated" }, { status: 401, headers: NO_STORE });
  if (result.status === "failed" && result.httpStatus === 404)
    return NextResponse.json({ status: "inaccessible" }, { status: 404, headers: NO_STORE });
  if (result.status !== "ok") return NextResponse.json({ status: "unavailable" }, { status: 502, headers: NO_STORE });
  return NextResponse.json({ status: "ready" }, { headers: NO_STORE });
}
