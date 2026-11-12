import { NextResponse } from "next/server";

import {
  mutateScopedAccessGrant,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const exactKeys = (value: unknown, keys: string[]) =>
  value !== null && typeof value === "object" && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));

export async function PATCH(request: Request, { params }: { params: Promise<{ grantId: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { grantId } = await params;
  if (!UUID.test(grantId)) return NextResponse.json({ status: "denied" }, { status: 404 });
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return NextResponse.json({ status: "invalid" }, { status: 415 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ status: "invalid" }, { status: 422 }); }
  if (body === null || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const input = body as Record<string, unknown>;
  const from = typeof input.effectiveFrom === "string" ? Date.parse(input.effectiveFrom) : Number.NaN;
  const until = typeof input.effectiveUntil === "string" ? Date.parse(input.effectiveUntil) : Number.NaN;
  if (
    !exactKeys(input, ["expectedRecordVersion", "permissionIds", "effectiveFrom", "effectiveUntil", "reason"]) ||
    !Number.isSafeInteger(input.expectedRecordVersion) || (input.expectedRecordVersion as number) < 1 ||
    !Array.isArray(input.permissionIds) || input.permissionIds.length === 0 ||
    input.permissionIds.some((value) => typeof value !== "string" || !value.trim() || value.length > 128) ||
    new Set(input.permissionIds).size !== input.permissionIds.length ||
    !Number.isFinite(from) || !Number.isFinite(until) || from >= until ||
    typeof input.reason !== "string" || !input.reason.trim() || input.reason.length > 1000
  ) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await mutateScopedAccessGrant(handle, {
    action: "narrow", grantId, expectedRecordVersion: input.expectedRecordVersion as number,
    permissionIds: input.permissionIds as string[], effectiveFrom: input.effectiveFrom as string,
    effectiveUntil: input.effectiveUntil as string, reason: input.reason,
  });
  const status: Record<string, number> = { narrowed: 200, unauthenticated: 401, denied: 404, stale: 409, invalid: 422, unavailable: 502 };
  return NextResponse.json(result, { status: status[result.status] ?? 502, headers: { "Cache-Control": "private, no-store" } });
}
