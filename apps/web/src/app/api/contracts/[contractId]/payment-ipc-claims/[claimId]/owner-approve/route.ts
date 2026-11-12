import { NextResponse } from "next/server";

import {
  approvePaymentIpcClaimAsOwner,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isVersion = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 1;

export async function POST(request: Request, { params }: { params: Promise<{ contractId: string; claimId: string }> }) {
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
  if (!body || typeof body !== "object" || Array.isArray(body))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const value = body as Record<string, unknown>;
  const base = ["commandId", "expectedBusinessVersion", "expectedConcurrencyVersion"];
  const payable = ["approvedPayableCurrency", "approvedPayableEvidenceFileVersionId", "approvedPayableMinor"];
  const keys = Object.keys(value).sort();
  const hasPayable = payable.some((key) => key in value);
  if (
    !UUID.test(contractId) || !UUID.test(claimId) ||
    (keys.join(",") !== base.join(",") && keys.join(",") !== [...base, ...payable].sort().join(",")) ||
    typeof value.commandId !== "string" || !UUID.test(value.commandId) ||
    request.headers.get("idempotency-key") !== value.commandId ||
    !isVersion(value.expectedBusinessVersion) || !isVersion(value.expectedConcurrencyVersion) ||
    (hasPayable && (!Number.isSafeInteger(value.approvedPayableMinor) || Number(value.approvedPayableMinor) < 1 || Number(value.approvedPayableMinor) > 99999999999999 ||
      typeof value.approvedPayableCurrency !== "string" || !/^[A-Z]{3}$/.test(value.approvedPayableCurrency) ||
      typeof value.approvedPayableEvidenceFileVersionId !== "string" || !UUID.test(value.approvedPayableEvidenceFileVersionId)))
  ) return NextResponse.json({ status: "invalid" }, { status: 422 });

  const result = await approvePaymentIpcClaimAsOwner(handle, {
    contractId,
    claimId,
    commandId: value.commandId,
    expectedBusinessVersion: value.expectedBusinessVersion,
    expectedConcurrencyVersion: value.expectedConcurrencyVersion,
    retryKey: `owner-approve:${value.commandId}`,
    ...(hasPayable ? {
      approvedPayableMinor: Number(value.approvedPayableMinor),
      approvedPayableCurrency: value.approvedPayableCurrency as string,
      approvedPayableEvidenceFileVersionId: value.approvedPayableEvidenceFileVersionId as string,
    } : {}),
  });
  const status = ({ instructed: 202, replayed: 200, unauthenticated: 401, denied: 403, "subscription-required": 403, inaccessible: 404, conflict: 409, blocked: 422, invalid: 422, unavailable: 502 } as Record<string, number>)[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
