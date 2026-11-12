import { NextResponse } from "next/server";

import {
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
  signContractSiteHandover,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Context = { params: Promise<{ contractId: string; handoverId: string }> };

export async function POST(request: Request, { params }: Context) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, handoverId } = await params;
  if (!UUID.test(contractId) || !UUID.test(handoverId))
    return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  if (
    !body ||
    typeof body !== "object" ||
    Object.keys(body).sort().join(",") !== "commandId,expectedHandoverVersion" ||
    !UUID.test((body as { commandId?: string }).commandId ?? "") ||
    !Number.isSafeInteger((body as { expectedHandoverVersion?: number }).expectedHandoverVersion) ||
    (body as { expectedHandoverVersion: number }).expectedHandoverVersion < 1
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });

  const result = await signContractSiteHandover(handle, {
    contractId,
    handoverId,
    commandId: (body as { commandId: string }).commandId,
    expectedHandoverVersion: (body as { expectedHandoverVersion: number }).expectedHandoverVersion,
  });
  const status =
    {
      signed: 201,
      unauthenticated: 401,
      denied: 403,
      inaccessible: 404,
      conflict: 409,
      blocked: 422,
      "attachment-required": 422,
      invalid: 422,
      unavailable: 502,
    }[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
