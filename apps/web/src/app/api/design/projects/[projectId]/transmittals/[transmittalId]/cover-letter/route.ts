import { NextResponse } from "next/server";

import { readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE, uploadProjectDesignTransmittalCoverLetter } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type RouteContext = { params: Promise<{ projectId: string; transmittalId: string }> };

function responseFor(result: { status: string; [key: string]: unknown }) {
  const status = { attached: 201, pending: 202, unauthenticated: 401, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 }[result.status] ?? 502;
  return NextResponse.json(result, { status });
}

export async function POST(request: Request, { params }: RouteContext) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { projectId, transmittalId } = await params;
  if (!UUID.test(projectId) || !UUID.test(transmittalId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/form-data")) return NextResponse.json({ status: "invalid" }, { status: 415 });

  let form: FormData;
  try { form = await request.formData(); } catch { return NextResponse.json({ status: "invalid" }, { status: 422 }); }
  const commandId = form.get("command_id");
  const file = form.get("file");
  const keys = [...form.keys()];
  if (keys.some((key) => key !== "command_id" && key !== "file") || typeof commandId !== "string" || !UUID.test(commandId) || !(file instanceof File)) {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }

  return responseFor(await uploadProjectDesignTransmittalCoverLetter(handle, { projectId, transmittalId, commandId, file }));
}
