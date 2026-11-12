import { NextResponse } from "next/server";

import { readCookie, recordIpcPaymentInstallment, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isVersion = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 1;
const isAmount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 1 && value <= 99999999999999;
const isDate = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/.test(value) && Number.isFinite(Date.parse(value));
const isReference = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9._:/-]{2,127}$/.test(value);

export async function POST(request: Request, { params }: { params: Promise<{ contractId: string; ipcVersionId: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, ipcVersionId } = await params;
  if (!UUID.test(contractId) || !UUID.test(ipcVersionId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ status: "invalid" }, { status: 422 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const envelope = body as Record<string, unknown>;
  if (Object.keys(envelope).join(",") !== "command" || !envelope.command || typeof envelope.command !== "object" || Array.isArray(envelope.command)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const command = envelope.command as Record<string, unknown>;
  const requiredKeys = ["amountMinor", "businessVersion", "commandId", "commandType", "currency", "evidenceFileVersionIds", "expectedConcurrencyVersion", "retryKey", "target", "transferReference", "transferredAt", "verifiedTransferId"];
  if (Object.keys(command).sort().join(",") !== requiredKeys.sort().join(",") ||
      typeof command.commandId !== "string" || !UUID.test(command.commandId) || request.headers.get("Idempotency-Key") !== command.commandId ||
      command.commandType !== "ipc.payment-record" || !isAmount(command.amountMinor) || !isVersion(command.expectedConcurrencyVersion) ||
      typeof command.currency !== "string" || !/^[A-Z]{3}$/.test(command.currency) || !isDate(command.transferredAt) || !isReference(command.transferReference) ||
      typeof command.retryKey !== "string" || !/^[A-Za-z][A-Za-z0-9._:-]{2,127}$/.test(command.retryKey) ||
      typeof command.verifiedTransferId !== "string" || !UUID.test(command.verifiedTransferId) || !Array.isArray(command.evidenceFileVersionIds) ||
      command.evidenceFileVersionIds.length < 1 || command.evidenceFileVersionIds.length > 10 ||
      command.evidenceFileVersionIds.some((id) => typeof id !== "string" || !UUID.test(id)) || new Set(command.evidenceFileVersionIds).size !== command.evidenceFileVersionIds.length) {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  const target = command.target as Record<string, unknown> | null;
  const business = command.businessVersion as Record<string, unknown> | null;
  if (!target || !business || Array.isArray(target) || Array.isArray(business) ||
      Object.keys(target).sort().join(",") !== "businessVersion,recordId,recordType" || Object.keys(business).sort().join(",") !== "businessVersion,recordId,recordType" ||
      target.recordType !== "ipc-version" || business.recordType !== "ipc-version" || target.recordId !== ipcVersionId || business.recordId !== ipcVersionId ||
      !isVersion(target.businessVersion) || !isVersion(business.businessVersion) || target.businessVersion !== business.businessVersion) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await recordIpcPaymentInstallment(handle, {
    contractId, ipcVersionId, commandId: command.commandId, businessVersion: target.businessVersion,
    expectedConcurrencyVersion: command.expectedConcurrencyVersion, retryKey: command.retryKey,
    transferReference: command.transferReference, verifiedTransferId: command.verifiedTransferId,
    amountMinor: command.amountMinor, currency: command.currency, transferredAt: command.transferredAt,
    evidenceFileVersionIds: command.evidenceFileVersionIds as string[],
  });
  const status = ({ recorded: 202, replayed: 202, unauthenticated: 401, denied: 403, "subscription-required": 403, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 } as Record<string, number>)[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
