import { NextResponse } from "next/server";

import { readCookie, SESSION_COOKIE } from "@/server/auth/bff";
import { siteAgentPlaces } from "@/server/auth/site-assistant";

/** Spec 357: where this person can use the site agent. */
export async function GET(request: Request) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const result = await siteAgentPlaces(handle);
  const status =
    ({ ready: 200, unauthenticated: 401, denied: 403, inaccessible: 404, unavailable: 502 } as Record<string, number>)[
      result.status
    ] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
