import { NextResponse } from "next/server";

import { readCookie, requestHasTrustedOrigin, requestHasValidCsrf, reviewManualSiteNcr, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request, { params }: { params: Promise<{ contractId: string; ncrId: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, ncrId } = await params;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ status: "invalid" }, { status: 422 }); }
  if (!body || typeof body !== "object" || Array.isArray(body) || !UUID.test(contractId) || !UUID.test(ncrId)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const value = body as Record<string, unknown>;
  const expected = ["businessVersion", "commandId", "decision", "decisionId", "evidenceFileVersionIds", "furtherInstructions", "reason", "responseBusinessVersion", "responseId"];
  if (Object.keys(value).sort().join(",") !== expected.join(",") || !UUID.test(String(value.commandId ?? "")) || !UUID.test(String(value.decisionId ?? "")) || !UUID.test(String(value.responseId ?? "")) || !Number.isSafeInteger(value.businessVersion) || Number(value.businessVersion) < 1 || !Number.isSafeInteger(value.responseBusinessVersion) || Number(value.responseBusinessVersion) < 1 || !["closed", "further-instructions"].includes(String(value.decision)) || typeof value.reason !== "string" || typeof value.furtherInstructions !== "string" && value.furtherInstructions !== null || !Array.isArray(value.evidenceFileVersionIds) || !value.evidenceFileVersionIds.every((id) => typeof id === "string" && UUID.test(id))) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await reviewManualSiteNcr(handle, { contractId, ncrId, commandId: value.commandId as string, businessVersion: Number(value.businessVersion), decisionId: value.decisionId as string, responseId: value.responseId as string, responseBusinessVersion: Number(value.responseBusinessVersion), decision: value.decision as "closed" | "further-instructions", reason: value.reason, furtherInstructions: value.furtherInstructions as string | null, evidenceFileVersionIds: value.evidenceFileVersionIds as string[] });
  const status = ({ reviewed: 201, unauthenticated: 401, denied: 403, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 } as Record<string, number>)[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
