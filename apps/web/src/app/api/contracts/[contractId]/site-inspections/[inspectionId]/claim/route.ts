import { NextResponse } from "next/server";
import {
  claimSiteInspection,
  readCookie,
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
  let body: { commandId?: string } = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  if (
    !UUID.test(contractId) ||
    !UUID.test(inspectionId) ||
    !UUID.test(body.commandId ?? "") ||
    Object.keys(body).length !== 1
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const commandId = body.commandId;
  if (!commandId) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await claimSiteInspection(handle, { contractId, inspectionId, commandId });
  const status =
    (
      {
        claimed: 201,
        unauthenticated: 401,
        denied: 403,
        inaccessible: 404,
        conflict: 409,
        invalid: 422,
        unavailable: 502,
      } as Record<string, number>
    )[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
