import { NextResponse } from "next/server";

import {
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
  submitTenderCommitteeClarificationResponse,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type RouteContext = { params: Promise<{ tenderId: string; requestId: string }> };

export async function POST(request: Request, { params }: RouteContext) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { tenderId, requestId } = await params;
  if (!UUID.test(tenderId) || !UUID.test(requestId))
    return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json"))
    return NextResponse.json({ status: "invalid" }, { status: 415 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).some((key) => key !== "response_text") ||
    typeof (body as Record<string, unknown>).response_text !== "string" ||
    !(body as Record<string, string>).response_text.trim() ||
    (body as Record<string, string>).response_text.length > 10000
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const commandId = request.headers.get("Idempotency-Key");
  if (!commandId || !/^[A-Za-z0-9._:-]{3,128}$/.test(commandId))
    return NextResponse.json({ status: "invalid" }, { status: 422 });

  const result = await submitTenderCommitteeClarificationResponse(handle, {
    tenderId,
    requestId,
    commandId,
    responseText: (body as Record<string, string>).response_text,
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
