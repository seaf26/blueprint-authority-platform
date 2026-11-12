import { NextResponse } from "next/server";

import { changeManualSiteNcrDeadline, readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request, { params }: { params: Promise<{ contractId: string; ncrId: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, ncrId } = await params;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ status: "invalid" }, { status: 422 }); }
  if (!body || typeof body !== "object" || Array.isArray(body) || !UUID.test(contractId) || !UUID.test(ncrId)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const value = body as Record<string, unknown>;
  const expected = ["businessVersion", "commandId", "deadlineAt", "reason", "revisionId"];
  if (Object.keys(value).sort().join(",") !== expected.join(",") || !UUID.test(String(value.commandId ?? "")) ||
      !UUID.test(String(value.revisionId ?? "")) || !Number.isSafeInteger(value.businessVersion) || Number(value.businessVersion) < 1 ||
      typeof value.deadlineAt !== "string" || !Number.isFinite(Date.parse(value.deadlineAt)) || typeof value.reason !== "string" || !value.reason.trim()) {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  const result = await changeManualSiteNcrDeadline(handle, {
    contractId,
    ncrId,
    commandId: value.commandId as string,
    businessVersion: Number(value.businessVersion),
    revisionId: value.revisionId as string,
    deadlineAt: value.deadlineAt,
    reason: value.reason,
  });
  const status = ({ changed: 201, replayed: 200, unauthenticated: 401, denied: 403, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 } as Record<string, number>)[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
