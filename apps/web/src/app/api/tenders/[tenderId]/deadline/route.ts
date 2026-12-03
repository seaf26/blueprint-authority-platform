import { NextResponse } from "next/server";

import { extendTenderBidDeadline, readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE } from "@/server/auth/bff";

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
  if (Object.keys(input).some((key) => !["expected_concurrency_version", "business_version", "deadline_at", "reason"].includes(key)) || !Number.isSafeInteger(input.expected_concurrency_version) || (input.expected_concurrency_version as number) < 1 || !Number.isSafeInteger(input.business_version) || (input.business_version as number) < 1 || typeof input.deadline_at !== "string" || !Number.isFinite(Date.parse(input.deadline_at)) || typeof input.reason !== "string" || !input.reason.trim() || input.reason.length > 1000) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const commandId = request.headers.get("Idempotency-Key");
  if (!commandId || !/^[A-Za-z0-9._:-]{3,128}$/.test(commandId)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await extendTenderBidDeadline(handle, { tenderId, commandId, expectedConcurrencyVersion: input.expected_concurrency_version as number, businessVersion: input.business_version as number, deadlineAt: input.deadline_at, reason: input.reason });
  const status = { extended: 201, unauthenticated: 401, denied: 403, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 }[result.status] ?? 502;
  return NextResponse.json(result, { status });
}
