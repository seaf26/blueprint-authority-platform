import { NextResponse } from "next/server";

import { openDesignRevisionViewer, readCookie, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type RouteContext = {
  params: Promise<{ projectId: string; drawingId: string; revisionId: string }>;
};

const PRIVATE_HEADERS = { "Cache-Control": "private, no-store, max-age=0", Pragma: "no-cache" };

// Spec 300: same-origin viewer state for one exact revision. Only the UUID route tuple and an optional
// `retry=1` are accepted; the Autodesk token in a ready result is returned once and never cached.
export async function GET(request: Request, { params }: RouteContext) {
  const sessionHandle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!sessionHandle) return NextResponse.json({ status: "unauthenticated" }, { status: 401, headers: PRIVATE_HEADERS });

  const { projectId, drawingId, revisionId } = await params;
  if (![projectId, drawingId, revisionId].every((value) => UUID.test(value))) {
    return NextResponse.json({ status: "inaccessible" }, { status: 404, headers: PRIVATE_HEADERS });
  }

  const retry = new URL(request.url).searchParams.get("retry") === "1";
  const result = await openDesignRevisionViewer(sessionHandle, projectId, drawingId, revisionId, retry);

  if (result.status === "ready") {
    return NextResponse.json(result, { status: 200, headers: PRIVATE_HEADERS });
  }
  const status =
    {
      "not-configured": 200,
      unsupported: 200,
      preparing: 200,
      failed: 200,
      unauthenticated: 401,
      denied: 403,
      inaccessible: 404,
      unavailable: 502,
    }[result.status] ?? 502;

  return NextResponse.json({ status: result.status }, { status, headers: PRIVATE_HEADERS });
}
