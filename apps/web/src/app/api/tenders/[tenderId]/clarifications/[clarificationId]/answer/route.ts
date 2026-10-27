import { NextResponse } from "next/server";

import {
  answerTenderClarification,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type RouteContext = { params: Promise<{ tenderId: string; clarificationId: string }> };

export async function POST(request: Request, { params }: RouteContext) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { tenderId, clarificationId } = await params;
  if (!UUID.test(tenderId) || !UUID.test(clarificationId))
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
  const status = input.status;
  if (
    Object.keys(input).some(
      (key) =>
        ![
          "expected_concurrency_version",
          "business_version",
          "question_version",
          "status",
          "answer_text",
          "reason",
        ].includes(key),
    ) ||
    !Number.isSafeInteger(input.expected_concurrency_version) ||
    (input.expected_concurrency_version as number) < 1 ||
    !Number.isSafeInteger(input.business_version) ||
    (input.business_version as number) < 1 ||
    !Number.isSafeInteger(input.question_version) ||
    (input.question_version as number) < 1 ||
    !["OutOfScope", "ScopeChangePending", "Answered"].includes(String(status)) ||
    typeof input.answer_text !== "string" ||
    input.answer_text.trim().length === 0 ||
    input.answer_text.length > 10000 ||
    !(
      input.reason === undefined ||
      input.reason === null ||
      (typeof input.reason === "string" && input.reason.trim().length > 0 && input.reason.length <= 10000)
    ) ||
    (status === "OutOfScope" && typeof input.reason !== "string")
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const commandId = request.headers.get("Idempotency-Key");
  if (!commandId || !/^[A-Za-z0-9._:-]{3,128}$/.test(commandId))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await answerTenderClarification(handle, {
    tenderId,
    clarificationId,
    commandId,
    expectedConcurrencyVersion: input.expected_concurrency_version as number,
    businessVersion: input.business_version as number,
    questionVersion: input.question_version as number,
    status: status as "OutOfScope" | "ScopeChangePending" | "Answered",
    answerText: input.answer_text,
    reason: typeof input.reason === "string" ? input.reason : null,
  });
  const responseStatus =
    {
      answered: 202,
      unauthenticated: 401,
      denied: 403,
      inaccessible: 404,
      conflict: 409,
      invalid: 422,
      unavailable: 502,
    }[result.status] ?? 502;
  return NextResponse.json(result, { status: responseStatus });
}
