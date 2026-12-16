import { NextResponse } from "next/server";

import { readCookie, SESSION_COOKIE } from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** The navbar bell: what is new for the signed-in person across their projects. */
export async function GET(request: Request) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401, headers: NO_STORE });
  const result = await onboardingSessionRequest(handle, "GET", "/api/v1/me/notifications");
  if (result.status === "unauthenticated")
    return NextResponse.json({ status: "unauthenticated" }, { status: 401, headers: NO_STORE });
  // An API without the bell yet answers 404 (the practice copy does): show an empty bell, not an error.
  if (result.status === "failed" && result.httpStatus === 404)
    return NextResponse.json({ status: "ready", unreadCount: 0, items: [] }, { headers: NO_STORE });
  if (result.status !== "ok") return NextResponse.json({ status: "unavailable" }, { status: 502, headers: NO_STORE });
  return NextResponse.json({ status: "ready", ...(result.data as object) }, { headers: NO_STORE });
}
