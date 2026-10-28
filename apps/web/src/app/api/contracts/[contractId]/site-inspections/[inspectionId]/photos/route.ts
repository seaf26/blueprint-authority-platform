import { NextResponse } from "next/server";

import {
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
  uploadSiteInspectionPhoto,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Context = { params: Promise<{ contractId: string; inspectionId: string }> };

export async function POST(request: Request, { params }: Context) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, inspectionId } = await params;
  const commandId = request.headers.get("idempotency-key");
  if (!UUID.test(contractId) || !UUID.test(inspectionId))
    return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  if (!commandId || !UUID.test(commandId)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/form-data"))
    return NextResponse.json({ status: "invalid" }, { status: 415 });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  const entries = [...form.entries()];
  if (entries.length !== 1 || entries[0]?.[0] !== "file" || !(entries[0][1] instanceof File))
    return NextResponse.json({ status: "invalid" }, { status: 422 });

  const result = await uploadSiteInspectionPhoto(handle, { inspectionId, commandId, file: entries[0][1] });
  const status =
    {
      uploaded: 201,
      unauthenticated: 401,
      denied: 403,
      inaccessible: 404,
      conflict: 409,
      invalid: 422,
      unavailable: 502,
    }[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
