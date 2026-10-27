import { NextResponse } from "next/server";

import {
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
  uploadGradeDSiteNcrResponseEvidence,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request, { params }: { params: Promise<{ contractId: string; ncrId: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, ncrId } = await params;
  let body: FormData;
  try {
    body = await request.formData();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  const allowed = ["commandId", "file", "responseBusinessVersion", "responseId"];
  if ([...body.keys()].sort().join(",") !== allowed.join(",") || !UUID.test(contractId) || !UUID.test(ncrId))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const commandId = body.get("commandId");
  const responseId = body.get("responseId");
  const responseBusinessVersion = body.get("responseBusinessVersion");
  const file = body.get("file");
  if (
    typeof commandId !== "string" ||
    typeof responseId !== "string" ||
    typeof responseBusinessVersion !== "string" ||
    !/^\d+$/.test(responseBusinessVersion) ||
    Number(responseBusinessVersion) < 1 ||
    !UUID.test(commandId) ||
    !UUID.test(responseId) ||
    !(file instanceof File)
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await uploadGradeDSiteNcrResponseEvidence(handle, {
    contractId,
    ncrId,
    responseId,
    responseBusinessVersion: Number(responseBusinessVersion),
    commandId,
    file,
  });
  const status =
    (
      {
        uploaded: 201,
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
