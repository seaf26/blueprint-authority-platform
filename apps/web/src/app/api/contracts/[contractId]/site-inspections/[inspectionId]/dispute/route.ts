import { NextResponse } from "next/server";

import {
  disputeSiteInspectionGrade,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);
const isBusinessRef = (
  value: unknown,
  recordType: string,
): value is { recordType: string; recordId: string; businessVersion: number } =>
  !!value &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  (value as Record<string, unknown>).recordType === recordType &&
  isUuid((value as Record<string, unknown>).recordId) &&
  Number.isSafeInteger((value as Record<string, unknown>).businessVersion) &&
  Number((value as Record<string, unknown>).businessVersion) >= 1;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ contractId: string; inspectionId: string }> },
) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, inspectionId } = await params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const value = body as Record<string, unknown>;
  const keys = ["contractId", "evidenceFileVersionIds", "originalDecisionRef", "reason", "target"];
  const target = value.target;
  const originalDecisionRef = value.originalDecisionRef;
  const evidenceFileVersionIds = value.evidenceFileVersionIds;
  if (
    !UUID.test(contractId) ||
    !UUID.test(inspectionId) ||
    Object.keys(value).sort().join(",") !== keys.join(",") ||
    value.contractId !== contractId ||
    !isBusinessRef(target, "inspection-request") ||
    target.recordType !== "inspection-request" ||
    target.recordId !== inspectionId ||
    !isBusinessRef(originalDecisionRef, "inspection-grade") ||
    originalDecisionRef.recordType !== "inspection-grade" ||
    typeof value.reason !== "string" ||
    value.reason.trim() === "" ||
    value.reason.length > 10000 ||
    !Array.isArray(evidenceFileVersionIds) ||
    evidenceFileVersionIds.length === 0 ||
    !evidenceFileVersionIds.every(isUuid) ||
    new Set(evidenceFileVersionIds).size !== evidenceFileVersionIds.length
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await disputeSiteInspectionGrade(handle, {
    contractId,
    inspectionId,
    commandId: request.headers.get("Idempotency-Key") ?? "",
    target: { recordType: "inspection-request", recordId: target.recordId, businessVersion: target.businessVersion },
    originalDecisionRef: {
      recordType: "inspection-grade",
      recordId: originalDecisionRef.recordId,
      businessVersion: originalDecisionRef.businessVersion,
    },
    reason: value.reason.trim(),
    evidenceFileVersionIds,
  });
  const status =
    {
      submitted: 201,
      unauthenticated: 401,
      denied: 403,
      inaccessible: 404,
      conflict: 409,
      invalid: 422,
      unavailable: 502,
    }[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
