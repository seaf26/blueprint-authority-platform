import { NextResponse } from "next/server";

import {
  readCookie,
  recordProjectDesignDependency,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DISCIPLINES = new Set(["architectural", "structural", "mep", "low-current", "civil"]);
const PRIVATE_HEADERS = { "Cache-Control": "private, no-store, max-age=0" };
type RouteContext = { params: Promise<{ projectId: string }> };

export async function POST(request: Request, { params }: RouteContext) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403, headers: PRIVATE_HEADERS });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401, headers: PRIVATE_HEADERS });

  const { projectId } = await params;
  if (!UUID.test(projectId)) return NextResponse.json({ status: "inaccessible" }, { status: 404, headers: PRIVATE_HEADERS });
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json"))
    return NextResponse.json({ status: "invalid" }, { status: 415, headers: PRIVATE_HEADERS });

  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422, headers: PRIVATE_HEADERS });
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    return NextResponse.json({ status: "invalid" }, { status: 422, headers: PRIVATE_HEADERS });

  const input = body as Record<string, unknown>;
  if (
    Object.keys(input).some((key) => !["command_id", "upstream_discipline", "blocked_discipline", "reason", "responsible_customer_account_id"].includes(key)) ||
    typeof input.command_id !== "string" || !UUID.test(input.command_id) ||
    typeof input.upstream_discipline !== "string" || !DISCIPLINES.has(input.upstream_discipline) ||
    typeof input.blocked_discipline !== "string" || !DISCIPLINES.has(input.blocked_discipline) ||
    input.upstream_discipline === input.blocked_discipline ||
    typeof input.reason !== "string" || !input.reason.trim() || input.reason.length > 2000 ||
    typeof input.responsible_customer_account_id !== "string" || !UUID.test(input.responsible_customer_account_id)
  ) return NextResponse.json({ status: "invalid" }, { status: 422, headers: PRIVATE_HEADERS });

  const result = await recordProjectDesignDependency(handle, {
    projectId,
    commandId: input.command_id,
    upstreamDiscipline: input.upstream_discipline,
    blockedDiscipline: input.blocked_discipline,
    reason: input.reason,
    responsibleCustomerAccountId: input.responsible_customer_account_id,
  });
  const status = {
    recorded: 201,
    unauthenticated: 401,
    forbidden: 403,
    ineligible: 422,
    inaccessible: 404,
    invalid: 422,
    conflict: 409,
    unavailable: 502,
  }[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: PRIVATE_HEADERS });
}
