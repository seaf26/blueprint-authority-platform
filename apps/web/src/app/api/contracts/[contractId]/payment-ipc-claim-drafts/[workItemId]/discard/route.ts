import { NextResponse } from "next/server";

import { discardPaymentIpcClaimDraft, readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request, { params }: { params: Promise<{ contractId: string; workItemId: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, workItemId } = await params;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ status: "invalid" }, { status: 422 }); }
  if (!UUID.test(contractId) || !UUID.test(workItemId) || !body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const value = body as Record<string, unknown>;
  if (Object.keys(value).join(",") !== "expectedVersion" || !Number.isSafeInteger(value.expectedVersion) || Number(value.expectedVersion) < 1) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const commandId = request.headers.get("Idempotency-Key");
  if (!commandId || !UUID.test(commandId)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await discardPaymentIpcClaimDraft(handle, { contractId, workItemId, commandId, expectedVersion: Number(value.expectedVersion) });
  const status = ({ discarded: 200, unauthenticated: 401, denied: 403, "subscription-required": 403, inaccessible: 404, conflict: 409, unavailable: 502 } as Record<string, number>)[result.status] ?? 422;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
