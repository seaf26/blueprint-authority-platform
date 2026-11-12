import { NextResponse } from "next/server";
import { readCookie, uploadPaymentIpcQuantityEvidence, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request, { params }: { params: Promise<{ contractId: string; claimId: string; lineId: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, claimId, lineId } = await params;
  const commandId = request.headers.get("idempotency-key") ?? "";
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!UUID.test(contractId) || !UUID.test(claimId) || !UUID.test(lineId) || !UUID.test(commandId) || [...(form?.keys() ?? [])].join(",") !== "file" || !(file instanceof File)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await uploadPaymentIpcQuantityEvidence(handle, { kind: "qs", contractId, targetId: claimId, lineId, commandId, file });
  const status = ({ uploaded: 201, replayed: 200, unauthenticated: 401, denied: 403, "subscription-required": 403, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 } as Record<string, number>)[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
