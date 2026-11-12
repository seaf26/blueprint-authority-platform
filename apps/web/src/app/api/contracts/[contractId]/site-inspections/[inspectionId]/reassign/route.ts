import { NextResponse } from "next/server";
import {
  readCookie,
  reassignSiteInspection,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ contractId: string; inspectionId: string }> },
) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, inspectionId } = await params;
  let body: { commandId?: string; targetAccountId?: string; recordVersion?: number } = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  if (
    !UUID.test(contractId) ||
    !UUID.test(inspectionId) ||
    !UUID.test(body.commandId ?? "") ||
    !UUID.test(body.targetAccountId ?? "") ||
    !Number.isSafeInteger(body.recordVersion) ||
    Object.keys(body).length !== 3
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await reassignSiteInspection(handle, {
    contractId,
    inspectionId,
    commandId: body.commandId!,
    targetAccountId: body.targetAccountId!,
    recordVersion: body.recordVersion!,
  });
  const status = ({ reassigned: 201, unauthenticated: 401, denied: 403, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 } as Record<string, number>)[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
