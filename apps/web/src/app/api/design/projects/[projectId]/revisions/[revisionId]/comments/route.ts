import { NextResponse } from "next/server";

import {
  raiseProjectDesignComment,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type RouteContext = { params: Promise<{ projectId: string; revisionId: string }> };
type Anchor = { x: number; y: number; z: number };

/** Optional spot on the drawing (the drawing viewer's own point): null when absent, false when malformed. */
function commentAnchor(value: unknown): Anchor | null | false {
  if (value === undefined || value === null) return null;
  if (typeof value !== "object" || Array.isArray(value)) return false;
  const point = value as Record<string, unknown>;
  const keys = Object.keys(point);
  if (keys.length !== 3 || !["x", "y", "z"].every((key) => keys.includes(key))) return false;
  if (!["x", "y", "z"].every((key) => typeof point[key] === "number" && Number.isFinite(point[key]))) return false;
  return { x: point.x as number, y: point.y as number, z: point.z as number };
}

function responseFor(result: { status: string; [key: string]: unknown }): NextResponse {
  const status = {
    raised: 201,
    replayed: 200,
    unauthenticated: 401,
    denied: 403,
    inaccessible: 404,
    frozen: 409,
    conflict: 409,
    invalid: 422,
    unavailable: 502,
  }[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request, { params }: RouteContext) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) {
    return NextResponse.json({ status: "invalid" }, { status: 403, headers: { "Cache-Control": "private, no-store" } });
  }
  const sessionHandle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!sessionHandle) return NextResponse.json({ status: "unauthenticated" }, { status: 401, headers: { "Cache-Control": "private, no-store" } });

  const { projectId, revisionId } = await params;
  if (!UUID.test(projectId) || !UUID.test(revisionId)) {
    return NextResponse.json({ status: "inaccessible" }, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  }
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    return NextResponse.json({ status: "invalid" }, { status: 415, headers: { "Cache-Control": "private, no-store" } });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422, headers: { "Cache-Control": "private, no-store" } });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ status: "invalid" }, { status: 422, headers: { "Cache-Control": "private, no-store" } });
  }
  const input = body as Record<string, unknown>;
  const anchor = commentAnchor(input.anchor);
  if (
    Object.keys(input).some((key) => !["command_id", "classification", "text", "anchor"].includes(key)) ||
    anchor === false ||
    typeof input.command_id !== "string" || !UUID.test(input.command_id) ||
    !["major", "minor"].includes(String(input.classification)) ||
    typeof input.text !== "string" || input.text.trim().length === 0 || input.text.length > 10000
  ) {
    return NextResponse.json({ status: "invalid" }, { status: 422, headers: { "Cache-Control": "private, no-store" } });
  }

  return responseFor(await raiseProjectDesignComment(sessionHandle, {
    projectId,
    revisionId,
    commandId: input.command_id,
    classification: input.classification as "major" | "minor",
    text: input.text.trim(),
    anchor,
  }));
}
