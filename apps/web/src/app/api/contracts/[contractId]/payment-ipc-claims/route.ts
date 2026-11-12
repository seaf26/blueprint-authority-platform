import { NextResponse } from "next/server";

import { readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE, submitPaymentIpcClaim } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DECIMAL = /^(?:0|[1-9][0-9]{0,20})(?:\.[0-9]{1,9})?$/;

export async function POST(request: Request, { params }: { params: Promise<{ contractId: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId } = await params;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ status: "invalid" }, { status: 422 }); }
  if (!UUID.test(contractId) || !body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const value = body as Record<string, unknown>;
  const keys = Object.keys(value).sort().join(",");
  const hasDraft = typeof value.draftId !== "undefined" || typeof value.draftBusinessVersion !== "undefined";
  const hasRevision = typeof value.revisesClaimId !== "undefined" || typeof value.expectedRevisionBusinessVersion !== "undefined";
  const allowedKeys = new Set([
    "commandId,lines",
    "commandId,draftBusinessVersion,draftId,lines",
    "commandId,expectedRevisionBusinessVersion,lines,revisesClaimId",
    "commandId,draftBusinessVersion,draftId,expectedRevisionBusinessVersion,lines,revisesClaimId",
  ]);
  if (!allowedKeys.has(keys) || !UUID.test(String(value.commandId)) ||
      (hasDraft && (!UUID.test(String(value.draftId)) || !Number.isSafeInteger(value.draftBusinessVersion) || Number(value.draftBusinessVersion) < 1)) ||
      (hasRevision && (!UUID.test(String(value.revisesClaimId)) || !Number.isSafeInteger(value.expectedRevisionBusinessVersion) || Number(value.expectedRevisionBusinessVersion) < 1)) ||
      !Array.isArray(value.lines) || value.lines.length < 1 || value.lines.length > 100) {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  const lines = [];
  const seen = new Set<string>();
  for (const line of value.lines) {
    if (!line || typeof line !== "object" || Array.isArray(line)) return NextResponse.json({ status: "invalid" }, { status: 422 });
    const item = line as Record<string, unknown>;
    if (Object.keys(item).sort().join(",") !== "acceptedQuantityBusinessVersion,acceptedQuantityId,claimedQuantity"
      || typeof item.acceptedQuantityId !== "string" || !UUID.test(item.acceptedQuantityId) || seen.has(item.acceptedQuantityId)
      || !Number.isSafeInteger(item.acceptedQuantityBusinessVersion) || Number(item.acceptedQuantityBusinessVersion) < 1
      || typeof item.claimedQuantity !== "string" || !DECIMAL.test(item.claimedQuantity)) return NextResponse.json({ status: "invalid" }, { status: 422 });
    seen.add(item.acceptedQuantityId);
    lines.push({ acceptedQuantityId: item.acceptedQuantityId, acceptedQuantityBusinessVersion: Number(item.acceptedQuantityBusinessVersion), claimedQuantity: item.claimedQuantity });
  }
  const result = await submitPaymentIpcClaim(handle, {
    contractId,
    commandId: value.commandId as string,
    ...(hasDraft ? { draftId: value.draftId as string, draftBusinessVersion: Number(value.draftBusinessVersion) } : {}),
    ...(hasRevision ? { revisesClaimId: value.revisesClaimId as string, expectedRevisionBusinessVersion: Number(value.expectedRevisionBusinessVersion) } : {}),
    lines,
  });
  const status = ({ submitted: 201, replayed: 200, unauthenticated: 401, denied: 403, "subscription-required": 403, inaccessible: 404, conflict: 409, blocked: 422, invalid: 422, "quantity-exceeded": 422, "work-item-mismatch": 422, "grade-not-claimable": 422, unavailable: 502 } as Record<string, number>)[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
