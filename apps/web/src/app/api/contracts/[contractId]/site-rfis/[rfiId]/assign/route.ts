import { NextResponse } from "next/server";

import { assignSiteRfi, readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request, { params }: { params: Promise<{ contractId: string; rfiId: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, rfiId } = await params;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ status: "invalid" }, { status: 422 }); }
  if (!UUID.test(contractId) || !UUID.test(rfiId) || !body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const value = body as Record<string, unknown>;
  const expected = ["assignedCustomerAccountId", "businessVersion", "commandId"];
  if (Object.keys(value).sort().join(",") !== expected.join(",") || typeof value.commandId !== "string" || !UUID.test(value.commandId)
    || typeof value.assignedCustomerAccountId !== "string" || !UUID.test(value.assignedCustomerAccountId) || !Number.isSafeInteger(value.businessVersion) || Number(value.businessVersion) < 1) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await assignSiteRfi(handle, { contractId, rfiId, commandId: value.commandId, businessVersion: Number(value.businessVersion), assignedCustomerAccountId: value.assignedCustomerAccountId });
  const status = ({ routed: 201, unauthenticated: 401, denied: 403, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 } as Record<string, number>)[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
