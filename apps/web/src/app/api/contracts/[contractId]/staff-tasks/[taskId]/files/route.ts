import { NextResponse } from "next/server";

import { readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE } from "@/server/auth/bff";
import { uploadStaffTaskFile } from "@/server/auth/site-staff-tasks";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BYTES = 20 * 1024 * 1024;
const STATUS = {
  unauthenticated: 401,
  denied: 403,
  inaccessible: 404,
  invalid: 422,
  "limit-reached": 422,
  conflict: 409,
  unavailable: 502,
} as const;

/** Adds one file to an open staff task: with the task (manager) or with the result (the person given it). */
export async function POST(request: Request, { params }: { params: Promise<{ contractId: string; taskId: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, taskId } = await params;
  const commandId = request.headers.get("idempotency-key") ?? "";
  if (!UUID.test(contractId) || !UUID.test(taskId) || !UUID.test(commandId))
    return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  const file = form.get("file");
  if (
    [...form.keys()].some((key) => key !== "file") ||
    !(file instanceof File) ||
    file.size === 0 ||
    file.size > MAX_BYTES
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await uploadStaffTaskFile(handle, contractId, taskId, commandId, file);
  if (result.status !== "ready") return NextResponse.json({ status: result.status }, { status: STATUS[result.status] });
  return NextResponse.json({ status: "ready", fileVersionId: result.fileVersionId }, { status: 201 });
}
