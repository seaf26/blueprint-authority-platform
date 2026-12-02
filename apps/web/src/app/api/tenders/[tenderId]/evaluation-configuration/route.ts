import { NextResponse } from "next/server";

import {
  configureTenderEvaluation,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
  tenderEvaluationConfigurationWorkspace,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COMMAND = /^[A-Za-z0-9._:-]{3,128}$/;
type Context = { params: Promise<{ tenderId: string }> };

function statusCode(status: string) {
  return ({ ready: 200, submitted: 201, unauthenticated: 401, denied: 403, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 } as Record<string, number>)[status] ?? 502;
}

export async function GET(request: Request, { params }: Context) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401, headers: { "Cache-Control": "private, no-store" } });
  const { tenderId } = await params;
  if (!UUID.test(tenderId)) return NextResponse.json({ status: "inaccessible" }, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  const result = await tenderEvaluationConfigurationWorkspace(handle, tenderId);
  return NextResponse.json(result, { status: statusCode(result.status), headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request, { params }: Context) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { tenderId } = await params;
  if (!UUID.test(tenderId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return NextResponse.json({ status: "invalid" }, { status: 415 });
  let input: Record<string, unknown>;
  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ status: "invalid" }, { status: 422 });
    input = body as Record<string, unknown>;
  } catch { return NextResponse.json({ status: "invalid" }, { status: 422 }); }
  const commandId = request.headers.get("Idempotency-Key");
  const allowed = ["commandId", "expectedVersion", "packageVersion", "amendmentAllowed", "criteria", "committeeAccountIds", "approvalAccountIds", "alternative_minimum_assessments", "alternative_decision_authority_account_id", "technical_pass_mark_percentage"];
  if (Object.keys(input).some((key) => !allowed.includes(key)) || input.commandId !== commandId || !commandId || !COMMAND.test(commandId) ||
    !Number.isSafeInteger(input.expectedVersion) || (input.expectedVersion as number) < 0 ||
    !Number.isSafeInteger(input.packageVersion) || (input.packageVersion as number) < 1 || typeof input.amendmentAllowed !== "boolean" ||
    !Array.isArray(input.criteria) || !Array.isArray(input.committeeAccountIds) || !Array.isArray(input.approvalAccountIds) ||
    !(input.technical_pass_mark_percentage === undefined || input.technical_pass_mark_percentage === null || (typeof input.technical_pass_mark_percentage === "number" && Number.isFinite(input.technical_pass_mark_percentage) && input.technical_pass_mark_percentage >= 0 && input.technical_pass_mark_percentage <= 100)) ||
    !(input.alternative_minimum_assessments === undefined || input.alternative_minimum_assessments === null || (Number.isSafeInteger(input.alternative_minimum_assessments) && (input.alternative_minimum_assessments as number) > 0)) ||
    !(input.alternative_decision_authority_account_id === undefined || input.alternative_decision_authority_account_id === null || (typeof input.alternative_decision_authority_account_id === "string" && UUID.test(input.alternative_decision_authority_account_id))))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  if ((input.alternative_minimum_assessments !== null && input.alternative_minimum_assessments !== undefined && (input.alternative_minimum_assessments as number) > input.committeeAccountIds.length) ||
    (input.alternative_decision_authority_account_id !== null && input.alternative_decision_authority_account_id !== undefined && !(input.committeeAccountIds as string[]).includes(input.alternative_decision_authority_account_id as string)))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await configureTenderEvaluation(handle, {
    tenderId, commandId, expectedVersion: input.expectedVersion as number, packageVersion: input.packageVersion as number,
    amendmentAllowed: input.amendmentAllowed, criteria: input.criteria as never[],
    committeeAccountIds: input.committeeAccountIds as string[], approvalAccountIds: input.approvalAccountIds as string[],
    alternativeMinimumAssessments: (input.alternative_minimum_assessments ?? null) as number | null,
    alternativeDecisionAuthorityAccountId: (input.alternative_decision_authority_account_id ?? null) as string | null,
    technicalPassMarkPercentage: (input.technical_pass_mark_percentage ?? null) as number | null,
  });
  return NextResponse.json(result, { status: statusCode(result.status) });
}
