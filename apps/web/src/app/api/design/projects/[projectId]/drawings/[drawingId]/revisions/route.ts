import { NextResponse } from "next/server";

import { readCookie, reserveProjectDesignRevision, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type RouteContext = { params: Promise<{ projectId: string; drawingId: string }> };

function responseFor(result: { status: string; [key: string]: unknown }) {
  const status = {
    created: 201,
    replayed: 200,
    unauthenticated: 401,
    forbidden: 403,
    inaccessible: 404,
    duplicate: 409,
    frozen: 409,
    superseded: 409,
    conflict: 409,
    invalid: 422,
    unavailable: 502,
  }[result.status] ?? 502;
  return NextResponse.json(result, { status });
}

export async function POST(request: Request, { params }: RouteContext) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) {
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  }
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { projectId, drawingId } = await params;
  if (![projectId, drawingId].every((value) => UUID.test(value))) {
    return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  }
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    return NextResponse.json({ status: "invalid" }, { status: 415 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  const input = body as Record<string, unknown>;
  if (
    Object.keys(input).some((key) => key !== "command_id" && key !== "revision_code" && key !== "supersedes_revision_id") ||
    typeof input.command_id !== "string" || !UUID.test(input.command_id) ||
    typeof input.revision_code !== "string" || input.revision_code.length > 64 || !/\S/.test(input.revision_code) ||
    !(input.supersedes_revision_id === undefined || input.supersedes_revision_id === null || (typeof input.supersedes_revision_id === "string" && UUID.test(input.supersedes_revision_id)))
  ) {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }

  return responseFor(await reserveProjectDesignRevision(handle, {
    projectId,
    drawingId,
    commandId: input.command_id,
    revisionCode: input.revision_code,
    supersedesRevisionId: input.supersedes_revision_id as string | null | undefined,
  }));
}
