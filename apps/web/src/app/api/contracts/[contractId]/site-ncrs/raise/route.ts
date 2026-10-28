import { NextResponse } from "next/server";

import { raiseManualSiteNcr, readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const disciplines = ["Architectural", "Structural", "Mechanical", "Electrical", "Plumbing"];

export async function POST(request: Request, { params }: { params: Promise<{ contractId: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId } = await params;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ status: "invalid" }, { status: 422 }); }
  if (!UUID.test(contractId) || !body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const value = body as Record<string, unknown>;
  const expected = ["commandId", "correctiveAction", "deadlineAt", "description", "discipline", "evidenceFileVersionIds", "location", "ncrId", "severity"];
  if (Object.keys(value).sort().join(",") !== expected.join(",") || !UUID.test(String(value.ncrId ?? "")) || !UUID.test(String(value.commandId ?? "")) || !disciplines.includes(String(value.discipline)) || typeof value.location !== "string" || typeof value.description !== "string" || typeof value.severity !== "string" || typeof value.correctiveAction !== "string" || typeof value.deadlineAt !== "string" || !Array.isArray(value.evidenceFileVersionIds) || !value.evidenceFileVersionIds.every((id) => typeof id === "string" && UUID.test(id))) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await raiseManualSiteNcr(handle, { contractId, ncrId: value.ncrId as string, commandId: value.commandId as string, discipline: value.discipline as string, location: value.location, description: value.description, severity: value.severity, correctiveAction: value.correctiveAction, deadlineAt: value.deadlineAt, evidenceFileVersionIds: value.evidenceFileVersionIds as string[] });
  const status = ({ raised: 201, unauthenticated: 401, denied: 403, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 } as Record<string, number>)[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
