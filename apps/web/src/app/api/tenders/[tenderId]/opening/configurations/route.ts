import { NextResponse } from "next/server";

import {
  configureTenderOpening,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COMMAND = /^[A-Za-z0-9._:-]{3,128}$/;
type RouteContext = { params: Promise<{ tenderId: string }> };

export async function POST(request: Request, { params }: RouteContext) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { tenderId } = await params;
  if (!UUID.test(tenderId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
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
    Object.keys(input).some(
      (key) =>
        ![
          "commandId",
          "expectedVersion",
          "chairAccountId",
          "memberAccountIds",
          "requiredAttendance",
          "openingAt",
        ].includes(key),
    ) ||
    input.commandId !== commandId ||
    !commandId ||
    !COMMAND.test(commandId) ||
    !Number.isSafeInteger(input.expectedVersion) ||
    (input.expectedVersion as number) < 0 ||
    typeof input.chairAccountId !== "string" ||
    !UUID.test(input.chairAccountId) ||
    !Array.isArray(input.memberAccountIds) ||
    input.memberAccountIds.length < 1 ||
    input.memberAccountIds.some((id) => typeof id !== "string" || !UUID.test(id)) ||
    new Set(input.memberAccountIds).size !== input.memberAccountIds.length ||
    !input.memberAccountIds.includes(input.chairAccountId) ||
    !Number.isSafeInteger(input.requiredAttendance) ||
    (input.requiredAttendance as number) < 1 ||
    (input.requiredAttendance as number) > input.memberAccountIds.length ||
    typeof input.openingAt !== "string" ||
    !Number.isFinite(Date.parse(input.openingAt))
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });

  const result = await configureTenderOpening(handle, {
    tenderId,
    commandId,
    expectedVersion: input.expectedVersion as number,
    chairAccountId: input.chairAccountId,
    memberAccountIds: input.memberAccountIds as string[],
    requiredAttendance: input.requiredAttendance as number,
    openingAt: input.openingAt,
  });
  const status =
    {
      submitted: 201,
      unauthenticated: 401,
      denied: 403,
      inaccessible: 404,
      conflict: 409,
      invalid: 422,
      unavailable: 502,
    }[result.status] ?? 502;
  return NextResponse.json(result, { status });
}
