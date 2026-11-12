import { NextResponse } from "next/server";

import { contractCompletionWorkspace, readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE, submitContractCompletionCommand } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Context = { params: Promise<{ contractId: string }> };

export async function GET(request: Request, { params }: Context) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId } = await params;
  if (!UUID.test(contractId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });

  const result = await contractCompletionWorkspace(handle, contractId);
  const status = { ready: 200, unauthenticated: 401, denied: 403, inaccessible: 404, unavailable: 502 }[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}

const COMMAND_FIELDS = {
  configure: ["expected_configuration_record_version", "defects_liability_duration_days", "defect_closure_authority_role_id"],
  issue: ["expected_contract_record_version", "effective_date", "outstanding_items", "evidence_file_version_ids"],
  countersign: ["certificate_version"],
  report: ["certificate_id", "certificate_version", "description", "responsible_party_reference", "evidence_file_version_ids"],
  correct: ["correction", "evidence_file_version_ids"],
  close: ["decision", "reason"],
} as const;

export async function POST(request: Request, { params }: Context) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId } = await params;
  if (!UUID.test(contractId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  let value: unknown;
  try { value = await request.json(); } catch { return NextResponse.json({ status: "invalid" }, { status: 422 }); }
  if (!value || typeof value !== "object" || Array.isArray(value)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const input = value as Record<string, unknown>;
  const action = input.action;
  if (typeof action !== "string" || !(action in COMMAND_FIELDS) || typeof input.commandId !== "string" || !UUID.test(input.commandId) ||
    Object.keys(input).some((key) => !["action", "commandId", "resourceId", "body"].includes(key)) ||
    !input.body || typeof input.body !== "object" || Array.isArray(input.body)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const resourceAction = ["countersign", "correct", "close"].includes(action);
  if ((resourceAction && !(typeof input.resourceId === "string" && UUID.test(input.resourceId))) || (!resourceAction && input.resourceId !== undefined)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const body = input.body as Record<string, unknown>;
  const expected = COMMAND_FIELDS[action as keyof typeof COMMAND_FIELDS];
  if (Object.keys(body).length !== expected.length || Object.keys(body).some((key) => !expected.includes(key as never))) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await submitContractCompletionCommand(handle, {
    contractId,
    commandId: input.commandId,
    action: action as keyof typeof COMMAND_FIELDS,
    ...(resourceAction ? { resourceId: input.resourceId as string } : {}),
    body,
  });
  const status = { created: 201, replayed: 200, unauthenticated: 401, denied: 403, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 }[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
