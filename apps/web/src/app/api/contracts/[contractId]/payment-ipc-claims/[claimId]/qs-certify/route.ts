import { NextResponse } from "next/server";

import {
  certifyPaymentIpcClaimQuantity,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DECIMAL = /^(?:0|[1-9][0-9]{0,20})\.[0-9]{9}$/;
const isVersion = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 1;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ contractId: string; claimId: string }> },
) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, claimId } = await params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const value = body as Record<string, unknown>;
  const expected = ["commandId", "expectedBusinessVersion", "expectedConcurrencyVersion", "qsQuantity", "reductionReason"];
  if (
    !UUID.test(contractId) || !UUID.test(claimId) || Object.keys(value).sort().join(",") !== expected.join(",")
    || typeof value.commandId !== "string" || !UUID.test(value.commandId)
    || request.headers.get("idempotency-key") !== value.commandId
    || !isVersion(value.expectedBusinessVersion) || !isVersion(value.expectedConcurrencyVersion)
    || typeof value.qsQuantity !== "string" || !DECIMAL.test(value.qsQuantity)
    || !(value.reductionReason === null || (typeof value.reductionReason === "string" && value.reductionReason.trim().length > 0 && value.reductionReason.length <= 4000))
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await certifyPaymentIpcClaimQuantity(handle, {
    contractId,
    claimId,
    commandId: value.commandId,
    expectedBusinessVersion: value.expectedBusinessVersion,
    expectedConcurrencyVersion: value.expectedConcurrencyVersion,
    qsQuantity: value.qsQuantity,
    reductionReason: value.reductionReason === null ? null : value.reductionReason.trim(),
  });
  const status = ({ certified: 201, replayed: 200, unauthenticated: 401, denied: 403, inaccessible: 404, conflict: 409, blocked: 422, invalid: 422, unavailable: 502 } as Record<string, number>)[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
