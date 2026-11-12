import { NextResponse } from "next/server";

import { readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE, submitVariationOrderCommand } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request, { params }: { params: Promise<{ contractId: string; variationOrderId: string; action: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, variationOrderId, action } = await params;
  if (!UUID.test(contractId) || !UUID.test(variationOrderId) || !["revise", "re-scope", "owner-value"].includes(action)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ status: "invalid" }, { status: 422 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const value = body as Record<string, unknown>;
  if (Object.keys(value).join(",") !== "command" || !value.command || typeof value.command !== "object" || Array.isArray(value.command)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const command = value.command as Record<string, unknown>;
  const baseFields = ["commandId", "commandType", "contractBusinessVersion", "decision", "rationale", "target"].sort();
  const reviseFields = ["changedScope", "commandId", "commandType", "contractBusinessVersion", "currency", "estimatedValue", "evidenceFileVersionIds", "origin", "reason", "target", "timeImpact"].sort();
  const isDecision = action === "re-scope" || action === "owner-value";
  const expectedFields = isDecision ? baseFields : reviseFields;
  const commandType = action === "revise" ? "payments.variation-order.revise"
    : action === "re-scope" ? "payments.variation-order.re-scope-decision" : "payments.variation-order.owner-value-decision";
  const target = command.target && typeof command.target === "object" && !Array.isArray(command.target) ? command.target as Record<string, unknown> : null;
  const commonValid = Object.keys(command).sort().join(",") === expectedFields.join(",") &&
    command.commandType === commandType && typeof command.commandId === "string" && UUID.test(command.commandId) &&
    typeof command.contractBusinessVersion === "number" && Number.isSafeInteger(command.contractBusinessVersion) && command.contractBusinessVersion >= 1 &&
    target !== null && Object.keys(target).sort().join(",") === "businessVersion,recordId,recordType" && target.recordType === "variation-order" &&
    target.recordId === variationOrderId && typeof target.businessVersion === "number" && Number.isSafeInteger(target.businessVersion) && target.businessVersion >= 1;
  if (!commonValid) return NextResponse.json({ status: "invalid" }, { status: 422 });

  if (isDecision) {
    if (!(command.decision === "approved" || command.decision === "rejected") || typeof command.rationale !== "string" || !command.rationale.trim() || command.rationale.length > 4000) return NextResponse.json({ status: "invalid" }, { status: 422 });
  } else {
    const estimate = typeof command.estimatedValue === "string" && /^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(command.estimatedValue) && command.estimatedValue.length <= 128;
    const evidence = Array.isArray(command.evidenceFileVersionIds) && command.evidenceFileVersionIds.length > 0 && command.evidenceFileVersionIds.length <= 20 &&
      command.evidenceFileVersionIds.every((id) => typeof id === "string" && UUID.test(id)) && new Set(command.evidenceFileVersionIds).size === command.evidenceFileVersionIds.length;
    if (typeof command.origin !== "string" || !command.origin.trim() || command.origin.length > 2000 ||
        typeof command.reason !== "string" || !command.reason.trim() || command.reason.length > 4000 ||
        typeof command.changedScope !== "string" || !command.changedScope.trim() || command.changedScope.length > 8000 || !estimate ||
        typeof command.currency !== "string" || !command.currency.trim() || command.currency.length > 32 ||
        typeof command.timeImpact !== "string" || !command.timeImpact.trim() || command.timeImpact.length > 2000 || !evidence) return NextResponse.json({ status: "invalid" }, { status: 422 });
  }

  const result = await submitVariationOrderCommand(handle, {
    action: action as "revise" | "re-scope" | "owner-value", contractId, variationOrderId,
    commandId: command.commandId as string, command,
  });
  const status = ({ committed: action === "revise" ? 201 : 202, replayed: 200, unauthenticated: 401, denied: 403, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 } as Record<string, number>)[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
