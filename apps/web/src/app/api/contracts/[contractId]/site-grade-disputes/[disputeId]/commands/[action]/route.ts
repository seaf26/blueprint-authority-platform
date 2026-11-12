import { NextResponse } from "next/server";

import {
  readCookie,
  recordSiteGradeDisputeAction,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTIONS = ["review", "escalate", "decide", "release"] as const;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ contractId: string; disputeId: string; action: string }> },
) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, disputeId, action } = await params;
  if (![contractId, disputeId].every((id) => UUID.test(id)) || !ACTIONS.includes(action as (typeof ACTIONS)[number]))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const value = payload as Record<string, unknown>;
  const commandId = request.headers.get("Idempotency-Key") ?? "";
  if (
    commandId.length < 3 ||
    commandId.length > 128 ||
    typeof value.reason !== "string" ||
    value.reason.trim() === "" ||
    !Array.isArray(value.evidenceFileVersionIds) ||
    !value.evidenceFileVersionIds.every((id) => typeof id === "string" && UUID.test(id))
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await recordSiteGradeDisputeAction(handle, {
    contractId,
    disputeId,
    action: action as (typeof ACTIONS)[number],
    commandId,
    payload: value,
  });
  const status =
    (
      {
        saved: 201,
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
