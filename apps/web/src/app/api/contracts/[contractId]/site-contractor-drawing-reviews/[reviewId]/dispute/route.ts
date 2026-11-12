import { NextResponse } from "next/server";

import {
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
  submitSiteContractorDrawingDispute,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);

export async function POST(request: Request, { params }: { params: Promise<{ contractId: string; reviewId: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, reviewId } = await params;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ status: "invalid" }, { status: 422 }); }
  if (!UUID.test(contractId) || !UUID.test(reviewId) || !body || typeof body !== "object" || Array.isArray(body))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const value = body as Record<string, unknown>;
  const evidence = value.evidenceFileVersionIds;
  const commandId = request.headers.get("Idempotency-Key") ?? "";
  if (Object.keys(value).sort().join(",") !== "evidenceFileVersionIds,reason" ||
    typeof value.reason !== "string" || !value.reason.trim() || value.reason.length > 10000 ||
    !Array.isArray(evidence) || evidence.length < 1 || evidence.length > 20 || !evidence.every(isUuid) ||
    new Set(evidence).size !== evidence.length || commandId.length < 3 || commandId.length > 128)
    return NextResponse.json({ status: "invalid" }, { status: 422 });

  const result = await submitSiteContractorDrawingDispute(handle, {
    contractId,
    reviewId,
    commandId,
    reason: value.reason.trim(),
    evidenceFileVersionIds: evidence,
  });
  const status = ({ submitted: 201, unauthenticated: 401, denied: 403, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 } as Record<string, number>)[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
