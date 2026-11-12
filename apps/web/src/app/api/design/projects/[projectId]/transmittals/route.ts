import { NextResponse } from "next/server";

import { createProjectDesignTransmittalDraft, readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type RouteContext = { params: Promise<{ projectId: string }> };

function responseFor(result: { status: string; [key: string]: unknown }) {
  const status = { created: 201, replayed: 200, unauthenticated: 401, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 }[result.status] ?? 502;
  return NextResponse.json(result, { status });
}

export async function POST(request: Request, { params }: RouteContext) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { projectId } = await params;
  if (!UUID.test(projectId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  if (!(request.headers.get("content-type") ?? "").toLowerCase().includes("application/json")) return NextResponse.json({ status: "invalid" }, { status: 415 });

  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ status: "invalid" }, { status: 422 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const input = body as Record<string, unknown>;
  const includedRevisionIds = input.included_revision_ids;
  if (
    Object.keys(input).some((key) => key !== "command_id" && key !== "included_revision_ids") ||
    typeof input.command_id !== "string" || !UUID.test(input.command_id) ||
    !Array.isArray(includedRevisionIds) || includedRevisionIds.length < 1 || includedRevisionIds.length > 100 ||
    includedRevisionIds.some((id) => typeof id !== "string" || !UUID.test(id)) ||
    new Set(includedRevisionIds).size !== includedRevisionIds.length
  ) return NextResponse.json({ status: "invalid" }, { status: 422 });

  return responseFor(await createProjectDesignTransmittalDraft(handle, {
    projectId,
    commandId: input.command_id,
    includedRevisionIds: includedRevisionIds as string[],
  }));
}
