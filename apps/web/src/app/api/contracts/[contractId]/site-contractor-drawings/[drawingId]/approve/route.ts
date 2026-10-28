import { NextResponse } from "next/server";

import {
  approveSiteContractorDrawing,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DECISIONS = ["approved-for-field", "rejected", "revise-and-resubmit"] as const;
type Decision = (typeof DECISIONS)[number];
type Context = { params: Promise<{ contractId: string; drawingId: string }> };

export async function POST(request: Request, { params }: Context) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, drawingId } = await params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const value = body as Record<string, unknown>;
  const expected = ["businessVersion", "commandId", "decision", "reason"];
  if (
    !UUID.test(contractId) ||
    !UUID.test(drawingId) ||
    Object.keys(value).sort().join(",") !== expected.join(",") ||
    typeof value.commandId !== "string" ||
    !UUID.test(value.commandId) ||
    !Number.isSafeInteger(value.businessVersion) ||
    (value.businessVersion as number) < 1 ||
    typeof value.decision !== "string" ||
    !DECISIONS.includes(value.decision as Decision) ||
    typeof value.reason !== "string" ||
    value.reason.trim().length === 0 ||
    value.reason.length > 10000
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await approveSiteContractorDrawing(handle, {
    drawingId,
    commandId: value.commandId,
    businessVersion: value.businessVersion as number,
    decision: value.decision as Decision,
    reason: value.reason,
  });
  const status =
    (
      {
        approved: 201,
        reviewed: 201,
        unauthenticated: 401,
        denied: 403,
        inaccessible: 404,
        conflict: 409,
        invalid: 422,
        unavailable: 502,
      } as Record<string, number>
    )[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
