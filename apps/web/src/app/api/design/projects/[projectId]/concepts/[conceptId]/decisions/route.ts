import { NextResponse } from "next/server";

import { decideProjectDesignConcept, readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PRIVATE_HEADERS = { "Cache-Control": "private, no-store, max-age=0" };
type RouteContext = { params: Promise<{ projectId: string; conceptId: string }> };

function responseFor(result: { status: string; [key: string]: unknown }) {
  const status = { decided: 201, replayed: 200, unauthenticated: 401, forbidden: 403, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 }[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: PRIVATE_HEADERS });
}

export async function POST(request: Request, { params }: RouteContext) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403, headers: PRIVATE_HEADERS });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401, headers: PRIVATE_HEADERS });
  const { projectId, conceptId } = await params;
  if (!UUID.test(projectId) || !UUID.test(conceptId)) return NextResponse.json({ status: "inaccessible" }, { status: 404, headers: PRIVATE_HEADERS });
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return NextResponse.json({ status: "invalid" }, { status: 415, headers: PRIVATE_HEADERS });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ status: "invalid" }, { status: 422, headers: PRIVATE_HEADERS }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ status: "invalid" }, { status: 422, headers: PRIVATE_HEADERS });
  const input = body as Record<string, unknown>;
  if (Object.keys(input).some((key) => !["command_id", "business_version", "file_version_id", "decision"].includes(key)) ||
    typeof input.command_id !== "string" || !UUID.test(input.command_id) ||
    !Number.isSafeInteger(input.business_version) || (input.business_version as number) < 1 ||
    typeof input.file_version_id !== "string" || !UUID.test(input.file_version_id) ||
    !(input.decision === "approved" || input.decision === "revise")) {
    return NextResponse.json({ status: "invalid" }, { status: 422, headers: PRIVATE_HEADERS });
  }
  return responseFor(await decideProjectDesignConcept(handle, {
    projectId, conceptId, commandId: input.command_id, businessVersion: input.business_version as number,
    fileVersionId: input.file_version_id, decision: input.decision,
  }));
}
