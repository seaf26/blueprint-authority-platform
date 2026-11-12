import { NextResponse } from "next/server";

import { readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE, submitContractProgrammeCommand } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Context = { params: Promise<{ contractId: string }> };

export async function POST(request: Request, { params }: Context) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId } = await params;
  if (!UUID.test(contractId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  let form: FormData;
  try { form = await request.formData(); } catch { return NextResponse.json({ status: "invalid" }, { status: 422 }); }
  const programmeId = form.get("programmeId"); const commandId = form.get("commandId"); const version = Number(form.get("version")); const file = form.get("file");
  if (typeof programmeId !== "string" || !UUID.test(programmeId) || typeof commandId !== "string" || !UUID.test(commandId) || !Number.isSafeInteger(version) || version < 1 || !(file instanceof File) || file.size <= 0) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await submitContractProgrammeCommand(handle, { contractId, commandId, kind: "source", programmeId, version, file });
  const status = { saved: 201, unauthenticated: 401, denied: 403, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 }[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
