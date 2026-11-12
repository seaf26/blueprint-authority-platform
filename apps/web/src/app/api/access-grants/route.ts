import { NextResponse } from "next/server";

import {
  issueScopedAccessGrant,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const exactKeys = (value: unknown, keys: string[]) =>
  value !== null && typeof value === "object" && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));

export async function POST(request: Request) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json"))
    return NextResponse.json({ status: "invalid" }, { status: 415 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  if (body === null || typeof body !== "object" || Array.isArray(body))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const input = body as Record<string, unknown>;
  const scope = input?.scope as Record<string, unknown> | undefined;
  const scopeValue: Record<string, unknown> = scope ?? {};
  const scopeKeys: Record<string, string[]> = {
    company: ["kind", "companyId"],
    project: ["kind", "projectId"],
    tender: ["kind", "projectId", "tenderId"],
    contract: ["kind", "projectId", "contractId"],
  };
  const expectedScopeKeys = scope?.kind ? scopeKeys[String(scope.kind)] : undefined;
  const commandId = request.headers.get("Idempotency-Key");
  if (
    !exactKeys(input, ["targetAccountId", "roleId", "permissionIds", "scope", "effectiveFrom", "effectiveUntil", "context", "restrictions", "reason"]) ||
    !UUID.test(commandId ?? "") ||
    typeof input.targetAccountId !== "string" || !UUID.test(input.targetAccountId) ||
    typeof input.roleId !== "string" || !input.roleId.trim() || input.roleId.length > 96 ||
    !Array.isArray(input.permissionIds) || input.permissionIds.length === 0 ||
    input.permissionIds.some((item) => typeof item !== "string" || !item.trim() || item.length > 128) ||
    new Set(input.permissionIds).size !== input.permissionIds.length ||
    !expectedScopeKeys || !exactKeys(scopeValue, expectedScopeKeys) ||
    expectedScopeKeys.slice(1).some((key) => typeof scopeValue[key] !== "string" || !UUID.test(scopeValue[key] as string)) ||
    typeof input.effectiveFrom !== "string" || !Number.isFinite(Date.parse(input.effectiveFrom)) ||
    typeof input.effectiveUntil !== "string" || !Number.isFinite(Date.parse(input.effectiveUntil)) ||
    Date.parse(input.effectiveFrom as string) >= Date.parse(input.effectiveUntil as string) ||
    input.context === null || typeof input.context !== "object" || Array.isArray(input.context) ||
    input.restrictions === null || typeof input.restrictions !== "object" || Array.isArray(input.restrictions) ||
    typeof input.reason !== "string" || !input.reason.trim() || input.reason.length > 1000
  ) return NextResponse.json({ status: "invalid" }, { status: 422 });

  const result = await issueScopedAccessGrant(handle, {
    commandId: commandId!,
    targetAccountId: input.targetAccountId as string,
    roleId: input.roleId,
    permissionIds: input.permissionIds as string[],
    scope: scope as {
      kind: "company"; companyId: string;
    } | {
      kind: "project"; projectId: string;
    } | {
      kind: "tender"; projectId: string; tenderId: string;
    } | {
      kind: "contract"; projectId: string; contractId: string;
    },
    effectiveFrom: input.effectiveFrom,
    effectiveUntil: input.effectiveUntil,
    context: input.context as Record<string, unknown>,
    restrictions: input.restrictions as Record<string, unknown>,
    reason: input.reason,
  });
  const status = {
    issued: 201,
    unauthenticated: 401,
    denied: 404,
    conflict: 409,
    invalid: 422,
    unavailable: 502,
  }[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
