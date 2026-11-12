import { NextResponse } from "next/server";

import { readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE, uploadIpcPaymentEvidence } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const version = (value: FormDataEntryValue | null): number | null => typeof value === "string" && /^[1-9]\d{0,8}$/.test(value) ? Number(value) : null;

export async function POST(request: Request, { params }: { params: Promise<{ contractId: string; ipcVersionId: string; evidenceKind: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, ipcVersionId, evidenceKind } = await params;
  const commandId = request.headers.get("Idempotency-Key");
  const kind = evidenceKind === "approved-payable" || evidenceKind === "payment-transfer" ? evidenceKind : null;
  if (!UUID.test(contractId) || !UUID.test(ipcVersionId) || typeof commandId !== "string" || !UUID.test(commandId) || !kind) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/form-data")) return NextResponse.json({ status: "invalid" }, { status: 415 });
  let form: FormData;
  try { form = await request.formData(); } catch { return NextResponse.json({ status: "invalid" }, { status: 422 }); }
  const keys = [...form.keys()].sort();
  const businessVersion = version(form.get("businessVersion"));
  const expectedConcurrencyVersion = version(form.get("expectedConcurrencyVersion"));
  const file = form.get("file");
  if (keys.join(",") !== "businessVersion,expectedConcurrencyVersion,file" || businessVersion === null || expectedConcurrencyVersion === null ||
      !(file instanceof File) || file.size < 1 || file.size > 20 * 1024 * 1024) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await uploadIpcPaymentEvidence(handle, { kind, contractId, ipcVersionId, businessVersion, expectedConcurrencyVersion, commandId, file });
  const status = ({ uploaded: 201, replayed: 200, unauthenticated: 401, denied: 403, "subscription-required": 403, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 } as Record<string, number>)[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
