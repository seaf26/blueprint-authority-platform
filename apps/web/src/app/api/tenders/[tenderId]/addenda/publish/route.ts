import { NextResponse } from "next/server";

import {
  publishTenderAddendum,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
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
  if (
    Object.keys(input).some(
      (key) =>
        ![
          "source_clarification_id",
          "source_response_version",
          "expected_concurrency_version",
          "business_version",
          "affected_file_version_ids",
          "supersedes_number",
        ].includes(key),
    ) ||
    typeof input.source_clarification_id !== "string" ||
    !UUID.test(input.source_clarification_id) ||
    !Number.isSafeInteger(input.source_response_version) ||
    (input.source_response_version as number) < 1 ||
    !Number.isSafeInteger(input.expected_concurrency_version) ||
    (input.expected_concurrency_version as number) < 1 ||
    !Number.isSafeInteger(input.business_version) ||
    (input.business_version as number) < 1 ||
    !Array.isArray(input.affected_file_version_ids) ||
    input.affected_file_version_ids.length < 1 ||
    input.affected_file_version_ids.length > 30 ||
    input.affected_file_version_ids.some((id) => typeof id !== "string" || !UUID.test(id)) ||
    !(input.supersedes_number === undefined || input.supersedes_number === null || (Number.isSafeInteger(input.supersedes_number) && (input.supersedes_number as number) > 0))
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const commandId = request.headers.get("Idempotency-Key");
  if (!commandId || !/^[A-Za-z0-9._:-]{3,128}$/.test(commandId))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await publishTenderAddendum(handle, {
    tenderId,
    clarificationId: input.source_clarification_id,
    responseVersion: input.source_response_version as number,
    expectedConcurrencyVersion: input.expected_concurrency_version as number,
    businessVersion: input.business_version as number,
    affectedFileVersionIds: input.affected_file_version_ids as string[],
    supersedesNumber: input.supersedes_number as number | null | undefined,
    commandId,
  });
  const status =
    {
      published: 202,
      unauthenticated: 401,
      denied: 403,
      inaccessible: 404,
      conflict: 409,
      invalid: 422,
      unavailable: 502,
    }[result.status] ?? 502;
  return NextResponse.json(result, { status });
}
