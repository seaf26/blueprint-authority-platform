import { NextResponse } from "next/server";
import { ownerEscalatedIpcQuantityDisputes, readCookie, recordPaymentIpcQuantityDispute, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request, { params }: { params: Promise<{ contractId: string }> }) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId } = await params;
  const commandId = request.headers.get("idempotency-key") ?? "";
  if (!UUID.test(contractId)) return NextResponse.json({ status: "denied" }, { status: 404 });
  const result = await ownerEscalatedIpcQuantityDisputes(handle, contractId);
  const status = ({ ready: 200, denied: 404, unauthenticated: 401, unavailable: 502 } as Record<string, number>)[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request, { params }: { params: Promise<{ contractId: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId } = await params;
  const commandId = request.headers.get("idempotency-key") ?? "";
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ status: "invalid" }, { status: 422 }); }
  if (!UUID.test(contractId) || !UUID.test(commandId) || !body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const value = body as Record<string, unknown>;
  if (Object.keys(value).sort().join(",") !== "claimId,claimLineId,evidenceFileVersionIds,expectedBusinessVersion" || typeof value.claimId !== "string" || !UUID.test(value.claimId) || typeof value.claimLineId !== "string" || !UUID.test(value.claimLineId) || !Number.isSafeInteger(value.expectedBusinessVersion) || (value.expectedBusinessVersion as number) < 1 || !Array.isArray(value.evidenceFileVersionIds) || value.evidenceFileVersionIds.length < 1 || value.evidenceFileVersionIds.length > 20 || value.evidenceFileVersionIds.some((id) => typeof id !== "string" || !UUID.test(id))) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await recordPaymentIpcQuantityDispute(handle, { action: "submit", commandId, contractId, claimId: value.claimId, claimLineId: value.claimLineId, expectedBusinessVersion: value.expectedBusinessVersion as number, evidenceFileVersionIds: value.evidenceFileVersionIds as string[] });
  const status = ({ recorded: 201, replayed: 200, unauthenticated: 401, denied: 403, "subscription-required": 403, inaccessible: 404, conflict: 409, blocked: 422, invalid: 422, unavailable: 502 } as Record<string, number>)[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
