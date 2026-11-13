import { NextResponse } from "next/server";

import { commandTenderAlternative, readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE, tenderAlternatives } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COMMAND = /^[A-Za-z0-9._:-]{3,128}$/;
type Context = { params: Promise<{ tenderId: string; bidId: string }> };
const statuses: Record<string, number> = { ready: 200, recorded: 201, unauthenticated: 401, denied: 403, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 };

export async function GET(request: Request, { params }: Context) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401, headers: { "Cache-Control": "private, no-store" } });
  const { tenderId, bidId } = await params;
  if (!UUID.test(tenderId) || !UUID.test(bidId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const result = await tenderAlternatives(handle, tenderId, bidId);
  return NextResponse.json(result, { status: statuses[result.status] ?? 502, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request, { params }: Context) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { tenderId, bidId } = await params;
  if (!UUID.test(tenderId) || !UUID.test(bidId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return NextResponse.json({ status: "invalid" }, { status: 415 });
  const commandId = request.headers.get("Idempotency-Key");
  if (!commandId || !COMMAND.test(commandId)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ status: "invalid" }, { status: 422 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const input = body as Record<string, unknown>;
  if (Object.keys(input).some((key) => !["title", "rationale", "expected_package_version", "expected_bid_version"].includes(key)) ||
    typeof input.title !== "string" || !input.title.trim() || input.title.length > 240 || typeof input.rationale !== "string" || !input.rationale.trim() || input.rationale.length > 10000 ||
    !Number.isSafeInteger(input.expected_package_version) || (input.expected_package_version as number) < 1 || !Number.isSafeInteger(input.expected_bid_version) || (input.expected_bid_version as number) < 1)
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await commandTenderAlternative(handle, { tenderId, bidId, commandId, path: "", payload: input });
  return NextResponse.json(result, { status: statuses[result.status] ?? 502 });
}
