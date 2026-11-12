import { NextResponse } from "next/server";

import {
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
  verifySiteSystemOutage,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Context = { params: Promise<{ contractId: string; outageId: string }> };

export async function POST(request: Request, { params }: Context) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, outageId } = await params;
  const commandId = request.headers.get("idempotency-key");
  if (!UUID.test(contractId) || !UUID.test(outageId))
    return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  if (
    !commandId ||
    !UUID.test(commandId) ||
    !(request.headers.get("content-type") ?? "").toLowerCase().includes("application/json")
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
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
    Object.keys(body).sort().join(",") !== "endAt,evidenceFileVersionId,startAt"
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const values = body as Record<string, unknown>;
  if (
    typeof values.startAt !== "string" ||
    typeof values.endAt !== "string" ||
    typeof values.evidenceFileVersionId !== "string" ||
    !UUID.test(values.evidenceFileVersionId)
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await verifySiteSystemOutage(handle, {
    contractId,
    outageId,
    commandId,
    startAt: values.startAt,
    endAt: values.endAt,
    evidenceFileVersionId: values.evidenceFileVersionId,
  });
  const status =
    (
      {
        verified: 201,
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
