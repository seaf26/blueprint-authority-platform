import { NextResponse } from "next/server";

import { readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE, uploadTenderEvidence } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type RouteContext = { params: Promise<{ tenderId: string }> };

export async function POST(request: Request, { params }: RouteContext) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { tenderId } = await params;
  if (!UUID.test(tenderId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/form-data"))
    return NextResponse.json({ status: "invalid" }, { status: 415 });

  let form: FormData;
  try { form = await request.formData(); } catch { return NextResponse.json({ status: "invalid" }, { status: 422 }); }
  const keys = [...form.keys()];
  const registrationId = form.get("registration_id");
  const evidenceKind = form.get("evidence_kind");
  const expiresAt = form.get("expires_at");
  const file = form.get("file");
  const commandId = request.headers.get("Idempotency-Key");
  const duplicatedField = ["registration_id", "evidence_kind", "expires_at", "file"].some((key) => keys.filter((item) => item === key).length > 1);
  if (
    duplicatedField ||
    keys.some((key) => !["registration_id", "evidence_kind", "expires_at", "file"].includes(key)) ||
    keys.filter((key) => key === "file").length !== 1 ||
    typeof registrationId !== "string" || !UUID.test(registrationId) ||
    typeof evidenceKind !== "string" || evidenceKind.length === 0 || evidenceKind.length > 64 ||
    !(expiresAt === null || (typeof expiresAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(expiresAt))) ||
    !(file instanceof File) || typeof commandId !== "string" || !/^[A-Za-z0-9._:-]{3,128}$/.test(commandId)
  ) return NextResponse.json({ status: "invalid" }, { status: 422 });

  const result = await uploadTenderEvidence(handle, {
    tenderId, registrationId, evidenceKind, expiresAt, file, commandId,
  });
  const status = { created: 201, replayed: 200, unauthenticated: 401, denied: 403, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 }[result.status as string] ?? 502;
  return NextResponse.json(result, { status });
}
