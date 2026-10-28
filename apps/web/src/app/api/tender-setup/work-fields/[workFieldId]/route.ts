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
const CODE = /^[a-z0-9][a-z0-9-]{0,63}$/;
type RouteContext = { params: Promise<{ workFieldId: string }> };

export async function PATCH(request: Request, { params }: RouteContext) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { workFieldId } = await params;
  if (!UUID.test(workFieldId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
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
  const keys = Object.keys(input);
  if (
    keys.length === 0 ||
    keys.some((key) => !["code", "label", "active"].includes(key)) ||
    ("code" in input && (typeof input.code !== "string" || !CODE.test(input.code))) ||
    ("label" in input &&
      (typeof input.label !== "string" || input.label.trim().length === 0 || input.label.length > 160)) ||
    ("active" in input && typeof input.active !== "boolean") ||
    !commandId ||
    !COMMAND_ID.test(commandId)
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const payload = {
    ...(typeof input.code === "string" ? { code: input.code } : {}),
    ...(typeof input.label === "string" ? { label: input.label.trim() } : {}),
    ...(typeof input.active === "boolean" ? { active: input.active } : {}),
  };
  const result = await runTenderSetupCommand(handle, {
    commandId,
    route: `/api/v1/tender-work-fields/${encodeURIComponent(workFieldId)}`,
    method: "PATCH",
    payload,
  });
  const status =
    { saved: 200, unauthenticated: 401, denied: 403, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 }[
      result.status
    ] ?? 502;
  return NextResponse.json(result, { status });
}
