import { NextResponse } from "next/server";

import { confirmIpcPaymentReceipt, ipcPaymentPosition, readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request, { params }: { params: Promise<{ contractId: string; ipcVersionId: string }> }) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, ipcVersionId } = await params;
  if (!UUID.test(contractId) || !UUID.test(ipcVersionId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const result = await ipcPaymentPosition(handle, contractId, ipcVersionId);
  const status = ({ ready: 200, unauthenticated: 401, denied: 403, inaccessible: 404, unavailable: 502 } as Record<string, number>)[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request, { params }: { params: Promise<{ contractId: string; ipcVersionId: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, ipcVersionId } = await params;
  if (!UUID.test(contractId) || !UUID.test(ipcVersionId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ status: "invalid" }, { status: 422 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const value = body as Record<string, unknown>;
  if (Object.keys(value).sort().join(",") !== "businessVersion,commandId,expectedConcurrencyVersion,paymentEventId" ||
    typeof value.commandId !== "string" || !UUID.test(value.commandId) ||
    !Number.isSafeInteger(value.businessVersion) || Number(value.businessVersion) < 1 ||
    !Number.isSafeInteger(value.expectedConcurrencyVersion) || Number(value.expectedConcurrencyVersion) < 1 ||
    typeof value.paymentEventId !== "string" || !UUID.test(value.paymentEventId)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await confirmIpcPaymentReceipt(handle, {
    ipcVersionId,
    commandId: value.commandId,
    paymentEventId: value.paymentEventId,
    businessVersion: Number(value.businessVersion),
    expectedConcurrencyVersion: Number(value.expectedConcurrencyVersion),
    retryKey: `receipt:${ipcVersionId}:${value.paymentEventId}`,
  });
  const status = ({ confirmed: 202, replayed: 202, unauthenticated: 401, denied: 403, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 } as Record<string, number>)[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
