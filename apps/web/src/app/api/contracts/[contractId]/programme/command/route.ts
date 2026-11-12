import { NextResponse } from "next/server";

import { readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE, submitContractProgrammeCommand } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Context = { params: Promise<{ contractId: string }> };
const fields: Record<string, string[]> = {
  draft: ["activities", "expected_contract_business_version", "expected_contract_record_version", "planned_completion_date", "programme_id", "source_file_version_id"],
  submit: ["expected_contract_business_version", "expected_contract_record_version", "expected_programme_business_version"],
  review: ["decision", "expected_contract_business_version", "expected_contract_record_version", "expected_programme_business_version", "reason", "resident_engineer_override"],
  weekly: ["actuals", "correction_of_report_id", "correction_reason", "expected_contract_business_version", "week_ending"],
};

export async function POST(request: Request, { params }: Context) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId } = await params;
  if (!UUID.test(contractId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  let value: unknown;
  try { value = await request.json(); } catch { return NextResponse.json({ status: "invalid" }, { status: 422 }); }
  if (!value || typeof value !== "object") return NextResponse.json({ status: "invalid" }, { status: 422 });
  const input = value as Record<string, unknown>;
  const kind = input.kind;
  if (typeof kind !== "string" || !(kind in fields) || typeof input.commandId !== "string" || !UUID.test(input.commandId) || Object.keys(input).some((key) => !["kind", "commandId", "programmeId", "body"].includes(key)) || !input.body || typeof input.body !== "object") return NextResponse.json({ status: "invalid" }, { status: 422 });
  if (["submit", "review"].includes(kind) && (typeof input.programmeId !== "string" || !UUID.test(input.programmeId))) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const body = input.body as Record<string, unknown>;
  const keys = Object.keys(body).sort();
  const allowedKeys = fields[kind];
  const requiredKeys = kind === "draft" ? allowedKeys.filter((key) => key !== "programme_id") : allowedKeys;
  if (Object.keys(body).some((key) => !allowedKeys.includes(key)) || requiredKeys.some((key) => !(key in body))) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await submitContractProgrammeCommand(handle, { contractId, commandId: input.commandId, kind: kind as "draft" | "submit" | "review" | "weekly", programmeId: typeof input.programmeId === "string" ? input.programmeId : undefined, body: body as Record<string, unknown> });
  const status = { saved: 200, unauthenticated: 401, denied: 403, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 }[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
