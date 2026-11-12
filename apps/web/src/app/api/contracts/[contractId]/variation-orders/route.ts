import { NextResponse } from "next/server";

import { readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE, submitVariationOrderCommand, variationOrderHistory } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ESTIMATE = /^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/;

export async function GET(request: Request, { params }: { params: Promise<{ contractId: string }> }) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId } = await params;
  if (!UUID.test(contractId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const result = await variationOrderHistory(handle, contractId);
  const status = ({ ready: 200, unauthenticated: 401, denied: 403, inaccessible: 404, unavailable: 502 } as Record<string, number>)[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request, { params }: { params: Promise<{ contractId: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId } = await params;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ status: "invalid" }, { status: 422 }); }
  if (!UUID.test(contractId) || !body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const value = body as Record<string, unknown>;
  if (Object.keys(value).join(",") !== "command" || !value.command || typeof value.command !== "object" || Array.isArray(value.command)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const command = value.command as Record<string, unknown>;
  const fields = ["changedScope", "commandId", "commandType", "contractBusinessVersion", "currency", "estimatedValue", "evidenceFileVersionIds", "origin", "reason", "timeImpact", "workItemId"].sort();
  if (Object.keys(command).sort().join(",") !== fields.join(",") || command.commandType !== "payments.variation-order.raise" ||
      typeof command.commandId !== "string" || !UUID.test(command.commandId) || !Number.isSafeInteger(command.contractBusinessVersion) || Number(command.contractBusinessVersion) < 1 ||
      typeof command.workItemId !== "string" || !UUID.test(command.workItemId) ||
      typeof command.origin !== "string" || !command.origin.trim() || command.origin.length > 2000 ||
      typeof command.reason !== "string" || !command.reason.trim() || command.reason.length > 4000 ||
      typeof command.changedScope !== "string" || !command.changedScope.trim() || command.changedScope.length > 8000 ||
      typeof command.estimatedValue !== "string" || !ESTIMATE.test(command.estimatedValue) || command.estimatedValue.length > 128 ||
      typeof command.currency !== "string" || !command.currency.trim() || command.currency.length > 32 ||
      typeof command.timeImpact !== "string" || !command.timeImpact.trim() || command.timeImpact.length > 2000 ||
      !Array.isArray(command.evidenceFileVersionIds) || command.evidenceFileVersionIds.length < 1 || command.evidenceFileVersionIds.length > 20 ||
      !command.evidenceFileVersionIds.every((id) => typeof id === "string" && UUID.test(id)) || new Set(command.evidenceFileVersionIds).size !== command.evidenceFileVersionIds.length) {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  const result = await submitVariationOrderCommand(handle, { action: "raise", contractId, commandId: command.commandId, command });
  const status = ({ committed: 201, replayed: 200, unauthenticated: 401, denied: 403, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 } as Record<string, number>)[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
