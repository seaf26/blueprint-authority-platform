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
type LineDecision = {
  claimLineId: string;
  certifiedQuantity: string;
  measuredQuantity?: string;
  reductionReason: string | null;
  evidenceFileVersionIds?: string[];
};

function isLineDecision(value: unknown): value is LineDecision {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const line = value as Record<string, unknown>;
  const allowed = ["claimLineId", "certifiedQuantity", "measuredQuantity", "reductionReason", "evidenceFileVersionIds"];
  return Object.keys(line).every((key) => allowed.includes(key)) &&
    typeof line.claimLineId === "string" && UUID.test(line.claimLineId) &&
    typeof line.certifiedQuantity === "string" && DECIMAL.test(line.certifiedQuantity) &&
    (line.measuredQuantity === undefined || line.measuredQuantity === null || (typeof line.measuredQuantity === "string" && DECIMAL.test(line.measuredQuantity))) &&
    (line.reductionReason === null || (typeof line.reductionReason === "string" && line.reductionReason.trim().length > 0 && line.reductionReason.length <= 4000)) &&
    (line.evidenceFileVersionIds === undefined || (Array.isArray(line.evidenceFileVersionIds) && line.evidenceFileVersionIds.length <= 20 && line.evidenceFileVersionIds.every((id) => typeof id === "string" && UUID.test(id))));
}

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
  const allowed = [...expected, "lineDecisions"];
  const hasLineDecisions = Object.hasOwn(value, "lineDecisions");
  const lineDecisionValues = value.lineDecisions;
  const lineDecisions = Array.isArray(lineDecisionValues) ? lineDecisionValues.filter(isLineDecision) : [];
  if (
    !UUID.test(contractId) || !UUID.test(claimId) || Object.keys(value).some((key) => !allowed.includes(key)) || expected.some((key) => !Object.hasOwn(value, key)) || (hasLineDecisions && (!Array.isArray(lineDecisionValues) || lineDecisionValues.length < 1 || lineDecisionValues.length > 100 || lineDecisions.length !== lineDecisionValues.length))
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
    ...(hasLineDecisions ? { lineDecisions: lineDecisions.map((line) => ({ ...line, evidenceFileVersionIds: line.evidenceFileVersionIds ?? [] })) } : {}),
  });
  const status = ({ certified: 201, replayed: 200, unauthenticated: 401, denied: 403, "subscription-required": 403, inaccessible: 404, conflict: 409, blocked: 422, "unsupported-excess": 422, invalid: 422, unavailable: 502 } as Record<string, number>)[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
