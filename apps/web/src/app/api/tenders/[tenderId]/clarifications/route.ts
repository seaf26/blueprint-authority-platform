import { NextResponse } from "next/server";

import {
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
  submitTenderClarification,
  tenderClarifications,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type RouteContext = { params: Promise<{ tenderId: string }> };

export async function GET(request: Request, { params }: RouteContext) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { tenderId } = await params;
  if (!UUID.test(tenderId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const result = await tenderClarifications(handle, tenderId);
  const status =
    { ready: 200, unauthenticated: 401, denied: 403, inaccessible: 404, unavailable: 502 }[result.status] ?? 502;
  return NextResponse.json(result, { status });
}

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
  if (
    Object.keys(input).some(
      (key) =>
        !["expected_concurrency_version", "business_version", "source_file_version_id", "question_text"].includes(key),
    ) ||
    !Number.isSafeInteger(input.expected_concurrency_version) ||
    (input.expected_concurrency_version as number) < 1 ||
    !Number.isSafeInteger(input.business_version) ||
    (input.business_version as number) < 1 ||
    typeof input.source_file_version_id !== "string" ||
    !UUID.test(input.source_file_version_id) ||
    typeof input.question_text !== "string" ||
    input.question_text.trim().length === 0 ||
    input.question_text.length > 10000
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const commandId = request.headers.get("Idempotency-Key");
  if (typeof commandId !== "string" || !/^[A-Za-z0-9._:-]{3,128}$/.test(commandId))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await submitTenderClarification(handle, {
    tenderId,
    commandId,
    expectedConcurrencyVersion: input.expected_concurrency_version as number,
    businessVersion: input.business_version as number,
    sourceFileVersionId: input.source_file_version_id,
    questionText: input.question_text,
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
    }[result.status as string] ?? 502;
  return NextResponse.json(result, { status });
}
