import { NextResponse } from "next/server";

import {
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  runTenderSetupCommand,
  SESSION_COOKIE,
  tenderSetupWorkFields,
} from "@/server/auth/bff";

const COMMAND_ID = /^[A-Za-z0-9._:-]{3,128}$/;
const CODE = /^[a-z0-9][a-z0-9-]{0,63}$/;

export async function GET(request: Request) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const result = await tenderSetupWorkFields(handle);
  const status =
    { ready: 200, unauthenticated: 401, denied: 403, inaccessible: 404, unavailable: 502 }[result.status] ?? 502;
  return NextResponse.json(result, { status });
}

export async function POST(request: Request) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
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
    Object.keys(input).some((key) => !["code", "label"].includes(key)) ||
    typeof input.code !== "string" ||
    !CODE.test(input.code) ||
    typeof input.label !== "string" ||
    input.label.trim().length === 0 ||
    input.label.length > 160 ||
    !commandId ||
    !COMMAND_ID.test(commandId)
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });

  const result = await runTenderSetupCommand(handle, {
    commandId,
    route: "/api/v1/tender-work-fields",
    method: "POST",
    payload: { code: input.code, label: input.label.trim() },
  });
  const status =
    { saved: 201, unauthenticated: 401, denied: 403, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 }[
      result.status
    ] ?? 502;
  return NextResponse.json(result, { status });
}
