import { NextResponse } from "next/server";

import { commandTenderAlternative, readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COMMAND = /^[A-Za-z0-9._:-]{3,128}$/;
type Context = { params: Promise<{ tenderId: string; bidId: string; alternativeId: string; action: string }> };
const statuses: Record<string, number> = { recorded: 201, unauthenticated: 401, denied: 403, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 };

export async function POST(request: Request, { params }: Context) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { tenderId, bidId, alternativeId, action } = await params;
  if (![tenderId, bidId, alternativeId].every((id) => UUID.test(id))) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const pathByAction: Record<string, string> = { "commands:submit": "/commands:submit", "commands:request-committee-review": "/commands:request-committee-review", "committee-assessments": "/committee-assessments", "commands:decide": "/commands:decide", "commands:delete": "/commands:delete", evidence: "/evidence" };
  const path = pathByAction[action];
  if (!path) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const commandId = request.headers.get("Idempotency-Key");
  if (!commandId || !COMMAND.test(commandId)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  let payload: Record<string, unknown> | undefined;
  let file: Blob | undefined;
  if (action === "evidence") {
    if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/form-data")) return NextResponse.json({ status: "invalid" }, { status: 415 });
    let form: FormData;
    try { form = await request.formData(); } catch { return NextResponse.json({ status: "invalid" }, { status: 422 }); }
    const value = form.get("file");
    if ([...form.keys()].some((key) => key !== "file") || !(value instanceof Blob) || value.size === 0) return NextResponse.json({ status: "invalid" }, { status: 422 });
    file = value;
  } else {
    if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return NextResponse.json({ status: "invalid" }, { status: 415 });
    let body: unknown;
    try { body = await request.json(); } catch { return NextResponse.json({ status: "invalid" }, { status: 422 }); }
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ status: "invalid" }, { status: 422 });
    payload = body as Record<string, unknown>;
    const expectedKeys: Record<string, string[]> = {
      "commands:submit": ["expected_alternative_version"],
      "commands:delete": ["expected_alternative_version"],
      "commands:request-committee-review": ["expected_alternative_version", "expected_configuration_version"],
      "committee-assessments": ["expected_alternative_version", "decision", "reason"],
      "commands:decide": ["expected_alternative_version", "expected_configuration_version", "decision", "reason"],
    };
    const allowed = expectedKeys[action];
    if (!allowed || Object.keys(payload).some((key) => !allowed.includes(key)) || allowed.some((key) => !Object.hasOwn(payload!, key))) return NextResponse.json({ status: "invalid" }, { status: 422 });
    const versions = [payload.expected_alternative_version];
    if (action === "commands:request-committee-review" || action === "commands:decide") versions.push(payload.expected_configuration_version);
    if (versions.some((version) => !Number.isSafeInteger(version) || (version as number) < 1)) return NextResponse.json({ status: "invalid" }, { status: 422 });
    if (action === "committee-assessments" && !["compliant", "non_compliant"].includes(payload.decision as string)) return NextResponse.json({ status: "invalid" }, { status: 422 });
    if (action === "commands:decide" && !["admissible", "not_admissible"].includes(payload.decision as string)) return NextResponse.json({ status: "invalid" }, { status: 422 });
    if ((action === "committee-assessments" || action === "commands:decide") && (typeof payload.reason !== "string" || !payload.reason.trim() || payload.reason.length > 10000)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  const result = await commandTenderAlternative(handle, { tenderId, bidId, alternativeId, commandId, path, ...(payload ? { payload } : {}), ...(file ? { file } : {}) });
  return NextResponse.json(result, { status: statuses[result.status] ?? 502 });
}
