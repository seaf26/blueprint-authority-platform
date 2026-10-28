import { NextResponse } from "next/server";

import {
  evaluateTenderPrequalification,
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
          "expected_concurrency_version",
          "business_version",
          "attempt_id",
          "attempt_version",
          "criteria_id",
          "criteria_version",
          "decision",
          "score",
          "reason",
        ].includes(key),
    ) ||
    !Number.isSafeInteger(input.expected_concurrency_version) ||
    (input.expected_concurrency_version as number) < 1 ||
    !Number.isSafeInteger(input.business_version) ||
    (input.business_version as number) < 1 ||
    typeof input.attempt_id !== "string" ||
    !UUID.test(input.attempt_id) ||
    !Number.isSafeInteger(input.attempt_version) ||
    (input.attempt_version as number) < 1 ||
    typeof input.criteria_id !== "string" ||
    !UUID.test(input.criteria_id) ||
    !Number.isSafeInteger(input.criteria_version) ||
    (input.criteria_version as number) < 1 ||
    !["Pass", "Fail"].includes(input.decision as string) ||
    !Number.isSafeInteger(input.score) ||
    (input.score as number) < 0 ||
    !(input.reason === undefined || input.reason === null || typeof input.reason === "string") ||
    (input.decision === "Fail" && (typeof input.reason !== "string" || input.reason.trim().length === 0)) ||
    !commandId ||
    !COMMAND.test(commandId)
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });

  const result = await evaluateTenderPrequalification(handle, {
    tenderId,
    commandId,
    expectedConcurrencyVersion: input.expected_concurrency_version as number,
    businessVersion: input.business_version as number,
    attemptId: input.attempt_id as string,
    attemptVersion: input.attempt_version as number,
    criteriaId: input.criteria_id as string,
    criteriaVersion: input.criteria_version as number,
    decision: input.decision as "Pass" | "Fail",
    score: input.score as number,
    reason: typeof input.reason === "string" ? input.reason : null,
  });
  const status =
    {
      submitted: 202,
      unauthenticated: 401,
      denied: 403,
      inaccessible: 404,
      conflict: 409,
      invalid: 422,
      unavailable: 502,
    }[result.status as string] ?? 502;
  return NextResponse.json(result, { status });
}
