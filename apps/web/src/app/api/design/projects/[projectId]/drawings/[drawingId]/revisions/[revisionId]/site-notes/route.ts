import { NextResponse } from "next/server";

import {
  addDesignRevisionSiteNote,
  loadDesignRevisionSiteNotes,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CATEGORIES = ["coordination", "tolerance", "sequence", "safety", "missing-information", "other"] as const;
const PRIVATE_HEADERS = { "Cache-Control": "private, no-store, max-age=0", Pragma: "no-cache" };

type RouteContext = {
  params: Promise<{ projectId: string; drawingId: string; revisionId: string }>;
};

const FAILURE_STATUS: Record<string, number> = {
  unauthenticated: 401,
  denied: 403,
  inaccessible: 404,
  conflict: 409,
  invalid: 422,
  unavailable: 502,
};

function failure(status: string) {
  return NextResponse.json({ status }, { status: FAILURE_STATUS[status] ?? 502, headers: PRIVATE_HEADERS });
}

// Spec 300 phase 2. Same-origin list and add for one exact revision; only the UUID tuple, never a file or
// storage locator, is accepted from the caller.
export async function GET(request: Request, { params }: RouteContext) {
  const sessionHandle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!sessionHandle) return failure("unauthenticated");
  const { projectId, drawingId, revisionId } = await params;
  if (![projectId, drawingId, revisionId].every((value) => UUID.test(value))) return failure("inaccessible");

  const result = await loadDesignRevisionSiteNotes(sessionHandle, projectId, drawingId, revisionId);
  if (result.status !== "ok") return failure(result.status);
  return NextResponse.json(result, { status: 200, headers: PRIVATE_HEADERS });
}

export async function POST(request: Request, { params }: RouteContext) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return failure("invalid");
  const sessionHandle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!sessionHandle) return failure("unauthenticated");
  const { projectId, drawingId, revisionId } = await params;
  if (![projectId, drawingId, revisionId].every((value) => UUID.test(value))) return failure("inaccessible");
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return failure("invalid");

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return failure("invalid");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return failure("invalid");
  const input = body as Record<string, unknown>;
  const anchor = input.anchor as Record<string, unknown> | null | undefined;
  const validAnchor =
    anchor === null ||
    anchor === undefined ||
    (typeof anchor === "object" &&
      Object.keys(anchor).length === 3 &&
      ["x", "y", "z"].every((axis) => typeof anchor[axis] === "number" && Number.isFinite(anchor[axis])));

  if (
    Object.keys(input).some((key) => !["command_id", "category", "title", "body", "anchor"].includes(key)) ||
    typeof input.command_id !== "string" ||
    !UUID.test(input.command_id) ||
    !CATEGORIES.includes(input.category as (typeof CATEGORIES)[number]) ||
    typeof input.title !== "string" ||
    input.title.trim().length === 0 ||
    input.title.length > 120 ||
    typeof input.body !== "string" ||
    input.body.trim().length === 0 ||
    input.body.length > 2000 ||
    !validAnchor
  ) {
    return failure("invalid");
  }

  const result = await addDesignRevisionSiteNote(sessionHandle, {
    projectId,
    drawingId,
    revisionId,
    commandId: input.command_id,
    category: input.category as (typeof CATEGORIES)[number],
    title: input.title,
    body: input.body,
    anchor: anchor ? { x: anchor.x as number, y: anchor.y as number, z: anchor.z as number } : null,
  });
  if (result.status !== "created" && result.status !== "replayed") return failure(result.status);
  return NextResponse.json(result, { status: result.status === "created" ? 201 : 200, headers: PRIVATE_HEADERS });
}
