import { NextResponse } from "next/server";
import { readCookie, recordPaymentIpcOwnerDisputeReReview, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const version = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 1;

export async function POST(request: Request, { params }: { params: Promise<{ contractId: string; disputeId: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, disputeId } = await params;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ status: "invalid" }, { status: 422 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const value = body as Record<string, unknown>;
  const commandId = request.headers.get("idempotency-key");
  if (!UUID.test(contractId) || !UUID.test(disputeId) || Object.keys(value).sort().join(",") !== "commandId,expectedBusinessVersion,expectedConcurrencyVersion,responseReason" ||
      typeof value.commandId !== "string" || !UUID.test(value.commandId) || commandId !== value.commandId || !version(value.expectedBusinessVersion) || !version(value.expectedConcurrencyVersion) ||
      typeof value.responseReason !== "string" || value.responseReason.trim().length < 5 || value.responseReason.trim().length > 4000) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await recordPaymentIpcOwnerDisputeReReview(handle, { contractId, disputeId, commandId: value.commandId, expectedBusinessVersion: value.expectedBusinessVersion, expectedConcurrencyVersion: value.expectedConcurrencyVersion, responseReason: value.responseReason.trim() });
  const status = ({ reviewed: 201, replayed: 200, unauthenticated: 401, denied: 403, "subscription-required": 403, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 } as Record<string, number>)[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
