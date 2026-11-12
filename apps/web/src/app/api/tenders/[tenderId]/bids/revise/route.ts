import { NextResponse } from "next/server";

import { readCookie, requestHasTrustedOrigin, requestHasValidCsrf, reviseSealedTenderBid, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type RouteContext = { params: Promise<{ tenderId: string }> };

export async function POST(request: Request, { params }: RouteContext) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { tenderId } = await params;
  if (!UUID.test(tenderId) || !(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return NextResponse.json({ status: "invalid" }, { status: 422 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ status: "invalid" }, { status: 422 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const input = body as Record<string, unknown>;
  const allowed = ["expected_concurrency_version", "business_version", "current_bid_id", "current_bid_version", "package_version", "technical_file_version_id", "financial_envelope_id"];
  if (Object.keys(input).some((key) => !allowed.includes(key)) || !["expected_concurrency_version", "business_version", "current_bid_version", "package_version"].every((key) => Number.isSafeInteger(input[key]) && (input[key] as number) >= 1) || !["current_bid_id", "technical_file_version_id", "financial_envelope_id"].every((key) => typeof input[key] === "string" && UUID.test(input[key] as string)) || input.technical_file_version_id === input.financial_envelope_id) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const commandId = request.headers.get("Idempotency-Key");
  if (!commandId || !/^[A-Za-z0-9._:-]{3,128}$/.test(commandId)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await reviseSealedTenderBid(handle, { tenderId, commandId, expectedConcurrencyVersion: input.expected_concurrency_version as number, businessVersion: input.business_version as number, currentBidId: input.current_bid_id as string, currentBidVersion: input.current_bid_version as number, packageVersion: input.package_version as number, technicalFileVersionId: input.technical_file_version_id as string, financialEnvelopeId: input.financial_envelope_id as string });
  const status = { revised: 201, unauthenticated: 401, denied: 403, inaccessible: 404, conflict: 409, invalid: 422, "addenda-unacknowledged": 422, "window-closed": 422, unavailable: 502 }[result.status] ?? 502;
  return NextResponse.json(result, { status });
}
