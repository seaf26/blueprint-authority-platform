import { NextResponse } from "next/server";

import { readCookie, SESSION_COOKIE } from "@/server/auth/bff";
import { assistantHelpers } from "@/server/auth/site-assistant";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** Spec 356: the AI helpers this person can use, for the "AI helpers" row on Home. */
export async function GET(request: Request) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const result = await assistantHelpers(handle);
  const status =
    ({ ready: 200, unauthenticated: 401, denied: 403, inaccessible: 404, unavailable: 502 } as Record<string, number>)[
      result.status
    ] ?? 502;
  return NextResponse.json(result, { status, headers: NO_STORE });
}
