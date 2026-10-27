import { NextResponse } from "next/server";

import {
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  runTenderSetupCommand,
  SESSION_COOKIE,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COMMAND_ID = /^[A-Za-z0-9._:-]{3,128}$/;
type RouteContext = { params: Promise<{ projectId: string; workFieldId: string }> };

export async function PUT(request: Request, { params }: RouteContext) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { projectId, workFieldId } = await params;
  if (!UUID.test(projectId) || !UUID.test(workFieldId))
    return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json"))
    return NextResponse.json({ status: "invalid" }, { status: 415 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const input = body as Record<string, unknown>;
  const commandId = request.headers.get("Idempotency-Key");
  if (
    Object.keys(input).some((key) => !["criteria_id", "criteria_version"].includes(key)) ||
    !UUID.test(typeof input.criteria_id === "string" ? input.criteria_id : "") ||
    !Number.isSafeInteger(input.criteria_version) ||
    (input.criteria_version as number) < 1 ||
    !commandId ||
    !COMMAND_ID.test(commandId)
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await runTenderSetupCommand(handle, {
    commandId,
    route: `/api/v1/projects/${encodeURIComponent(projectId)}/tender-work-fields/${encodeURIComponent(workFieldId)}/criteria-active-version`,
    method: "PUT",
    payload: { criteria_id: input.criteria_id, criteria_version: input.criteria_version as number },
  });
  const status =
    { saved: 200, unauthenticated: 401, denied: 403, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 }[
      result.status
    ] ?? 502;
  return NextResponse.json(result, { status });
}
