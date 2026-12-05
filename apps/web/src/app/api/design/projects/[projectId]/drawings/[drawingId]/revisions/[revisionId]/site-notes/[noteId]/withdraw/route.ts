import { NextResponse } from "next/server";

import {
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
  withdrawDesignRevisionSiteNote,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PRIVATE_HEADERS = { "Cache-Control": "private, no-store, max-age=0", Pragma: "no-cache" };
const FAILURE_STATUS: Record<string, number> = {
  unauthenticated: 401,
  denied: 403,
  inaccessible: 404,
  conflict: 409,
  invalid: 422,
  unavailable: 502,
};

type RouteContext = {
  params: Promise<{ projectId: string; drawingId: string; revisionId: string; noteId: string }>;
};

function failure(status: string) {
  return NextResponse.json({ status }, { status: FAILURE_STATUS[status] ?? 502, headers: PRIVATE_HEADERS });
}

// Spec 300 phase 2: withdraw one note on an exact revision. A reason is required; nothing is deleted.
export async function POST(request: Request, { params }: RouteContext) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return failure("invalid");
  const sessionHandle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!sessionHandle) return failure("unauthenticated");
  const { projectId, drawingId, revisionId, noteId } = await params;
  if (![projectId, drawingId, revisionId, noteId].every((value) => UUID.test(value))) return failure("inaccessible");
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return failure("invalid");

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return failure("invalid");
  }
  const input = body as Record<string, unknown> | null;
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    Object.keys(input).some((key) => key !== "reason") ||
    typeof input.reason !== "string" ||
    input.reason.trim().length === 0 ||
    input.reason.length > 500
  ) {
    return failure("invalid");
  }

  const result = await withdrawDesignRevisionSiteNote(sessionHandle, {
    projectId,
    drawingId,
    revisionId,
    noteId,
    reason: input.reason,
  });
  if (result.status !== "withdrawn") return failure(result.status);
  return NextResponse.json(result, { status: 200, headers: PRIVATE_HEADERS });
}
