import { NextResponse } from "next/server";
import { readCookie, recordPaymentIpcQuantityDispute, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DECIMAL = /^(?:0|[1-9][0-9]{0,20})\.[0-9]{9}$/;

export async function POST(request: Request, { params }: { params: Promise<{ contractId: string; disputeId: string; action: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, disputeId, action } = await params;
  const commandId = request.headers.get("idempotency-key") ?? "";
  if (!UUID.test(contractId) || !UUID.test(disputeId) || !UUID.test(commandId) || !["re-review", "escalate", "resolve"].includes(action)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ status: "invalid" }, { status: 422 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const value = body as Record<string, unknown>;
  const expectedKeys = action === "escalate" ? "expectedBusinessVersion" : action === "re-review" ? "evidenceFileVersionIds,expectedBusinessVersion,rationale,supportedQuantity" : "expectedBusinessVersion,rationale,supportedQuantity";
  if (Object.keys(value).sort().join(",") !== expectedKeys || !Number.isSafeInteger(value.expectedBusinessVersion) || (value.expectedBusinessVersion as number) < 1 || (action !== "escalate" && (typeof value.supportedQuantity !== "string" || !DECIMAL.test(value.supportedQuantity) || typeof value.rationale !== "string" || !value.rationale.trim() || value.rationale.length > 4000)) || (action === "re-review" && (!Array.isArray(value.evidenceFileVersionIds) || value.evidenceFileVersionIds.length < 1 || value.evidenceFileVersionIds.length > 20 || value.evidenceFileVersionIds.some((id) => typeof id !== "string" || !UUID.test(id))))) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await recordPaymentIpcQuantityDispute(handle, { action: action as "re-review" | "escalate" | "resolve", commandId, contractId, disputeId, expectedBusinessVersion: value.expectedBusinessVersion as number, ...(typeof value.supportedQuantity === "string" ? { supportedQuantity: value.supportedQuantity } : {}), ...(typeof value.rationale === "string" ? { rationale: value.rationale.trim() } : {}), ...(Array.isArray(value.evidenceFileVersionIds) ? { evidenceFileVersionIds: value.evidenceFileVersionIds as string[] } : {}) });
  const status = ({ recorded: 201, replayed: 200, unauthenticated: 401, denied: 403, "subscription-required": 403, inaccessible: 404, conflict: 409, blocked: 422, invalid: 422, unavailable: 502 } as Record<string, number>)[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
