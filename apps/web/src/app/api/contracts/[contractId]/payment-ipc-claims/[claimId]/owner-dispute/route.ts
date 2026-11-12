import { NextResponse } from "next/server";
import { readCookie, recordPaymentIpcOwnerDispute, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const version = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 1;

export async function POST(request: Request, { params }: { params: Promise<{ contractId: string; claimId: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, claimId } = await params;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ status: "invalid" }, { status: 422 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const value = body as Record<string, unknown>;
  const commandId = request.headers.get("idempotency-key");
  if (!UUID.test(contractId) || !UUID.test(claimId) || Object.keys(value).sort().join(",") !== "commandId,expectedBusinessVersion,expectedConcurrencyVersion,reason" ||
      typeof value.commandId !== "string" || !UUID.test(value.commandId) || commandId !== value.commandId || !version(value.expectedBusinessVersion) || !version(value.expectedConcurrencyVersion) ||
      typeof value.reason !== "string" || value.reason.trim().length < 5 || value.reason.trim().length > 4000) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await recordPaymentIpcOwnerDispute(handle, { contractId, claimId, commandId: value.commandId, expectedBusinessVersion: value.expectedBusinessVersion, expectedConcurrencyVersion: value.expectedConcurrencyVersion, reason: value.reason.trim() });
  const status = ({ disputed: 201, replayed: 200, unauthenticated: 401, denied: 403, "subscription-required": 403, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 } as Record<string, number>)[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
