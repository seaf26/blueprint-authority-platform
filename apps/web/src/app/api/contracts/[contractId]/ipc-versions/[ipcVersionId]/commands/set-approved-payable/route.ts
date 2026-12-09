import { NextResponse } from "next/server";

import { readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE } from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isVersion = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 1;
const isAmount = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 1 && value <= 99999999999999;

/** Adds the exact payable amount to an IPC version the Owner approved without one (owner CEO / owner finance only; the API decides). */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ contractId: string; ipcVersionId: string }> },
) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, ipcVersionId } = await params;
  if (!UUID.test(contractId) || !UUID.test(ipcVersionId))
    return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const value = body as Record<string, unknown>;
  const keys = [
    "amountMinor",
    "businessVersion",
    "commandId",
    "currency",
    "evidenceFileVersionId",
    "expectedConcurrencyVersion",
  ];
  if (
    Object.keys(value).sort().join(",") !== keys.join(",") ||
    typeof value.commandId !== "string" ||
    !UUID.test(value.commandId) ||
    request.headers.get("Idempotency-Key") !== value.commandId ||
    !isVersion(value.businessVersion) ||
    !isVersion(value.expectedConcurrencyVersion) ||
    !isAmount(value.amountMinor) ||
    typeof value.currency !== "string" ||
    !/^[A-Z]{3}$/.test(value.currency) ||
    typeof value.evidenceFileVersionId !== "string" ||
    !UUID.test(value.evidenceFileVersionId)
  ) {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  const target = { recordType: "ipc-version", recordId: ipcVersionId, businessVersion: value.businessVersion };
  const result = await onboardingSessionRequest(
    handle,
    "POST",
    `/api/v1/contracts/${encodeURIComponent(contractId)}/ipc-versions/${encodeURIComponent(ipcVersionId)}/commands/set-approved-payable`,
    {
      command: {
        commandId: value.commandId,
        commandType: "ipc.approved-payable-set",
        target,
        businessVersion: target,
        expectedConcurrencyVersion: value.expectedConcurrencyVersion,
        retryKey: `approved-payable-set:${value.commandId}`,
        approvedPayableMinor: value.amountMinor,
        approvedPayableCurrency: value.currency,
        approvedPayableEvidenceFileVersionId: value.evidenceFileVersionId,
      },
    },
    { "Idempotency-Key": value.commandId },
  );
  const headers = { "Cache-Control": "private, no-store" };
  if (result.status === "ok")
    return NextResponse.json(
      { status: result.httpStatus === 200 ? "replayed" : "recorded" },
      { status: result.httpStatus === 200 ? 200 : 201, headers },
    );
  if (result.status === "unauthenticated")
    return NextResponse.json({ status: "unauthenticated" }, { status: 401, headers });
  if (result.status !== "failed") return NextResponse.json({ status: "unavailable" }, { status: 502, headers });
  if (result.code === "SUBSCRIPTION_REQUIRED" || result.code === "COMPANY_SUBSCRIPTION_REQUIRED")
    return NextResponse.json({ status: "subscription-required" }, { status: 403, headers });
  const status =
    ({ 400: "invalid", 403: "denied", 404: "inaccessible", 409: "conflict", 422: "invalid" } as Record<number, string>)[
      result.httpStatus
    ] ?? "unavailable";
  return NextResponse.json(
    { status, code: result.code },
    { status: result.httpStatus >= 400 && result.httpStatus < 500 ? result.httpStatus : 502, headers },
  );
}
