import { NextResponse } from "next/server";

import {
  changeScopedAccessGrantDisciplines,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NAMES = ["Architectural", "Structural", "Mechanical", "Electrical", "Plumbing"];

/** Owner request 20 Dec 2026: change the disciplines of a site engineer's role in one step. */
export async function POST(request: Request, { params }: { params: Promise<{ grantId: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { grantId } = await params;
  if (!UUID.test(grantId)) return NextResponse.json({ status: "denied" }, { status: 404 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  const input = (body ?? {}) as Record<string, unknown>;
  const disciplines = input.disciplines;
  if (
    !Number.isSafeInteger(input.expectedRecordVersion) ||
    (input.expectedRecordVersion as number) < 1 ||
    !Array.isArray(disciplines) ||
    disciplines.length === 0 ||
    disciplines.some((name) => !NAMES.includes(name as string)) ||
    new Set(disciplines).size !== disciplines.length ||
    typeof input.reason !== "string" ||
    !input.reason.trim() ||
    input.reason.length > 1000
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await changeScopedAccessGrantDisciplines(handle, {
    grantId,
    expectedRecordVersion: input.expectedRecordVersion as number,
    disciplines: disciplines as string[],
    reason: input.reason,
  });
  const status: Record<string, number> = {
    changed: 200,
    unauthenticated: 401,
    denied: 404,
    invalid: 422,
    unavailable: 502,
  };
  return NextResponse.json(result, {
    status: status[result.status] ?? 502,
    headers: { "Cache-Control": "private, no-store" },
  });
}
