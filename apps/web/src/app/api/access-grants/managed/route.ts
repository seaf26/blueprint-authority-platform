import { NextResponse } from "next/server";

import {
  manageableScopedAccessGrants,
  readCookie,
  requestHasTrustedOrigin,
  SESSION_COOKIE,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  // Browsers omit Origin on same-origin GET requests; Sec-Fetch-Site then states where the request came from.
  const sameOrigin = request.headers.get("origin") === null
    ? request.headers.get("sec-fetch-site") === "same-origin"
    : requestHasTrustedOrigin(request);
  if (!sameOrigin) return NextResponse.json({ status: "denied" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const url = new URL(request.url);
  const cursors = url.searchParams.getAll("after");
  if ([...url.searchParams.keys()].some((key) => key !== "after") || cursors.length > 1 || (cursors[0] && !UUID.test(cursors[0])))
    return NextResponse.json({ status: "invalid" }, { status: 422 });

  const result = await manageableScopedAccessGrants(handle, cursors[0] ?? null);
  const status = { ready: 200, unauthenticated: 401, denied: 403, invalid: 422, unavailable: 502 }[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
