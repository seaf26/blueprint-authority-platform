import { NextResponse } from "next/server";

import { readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE, uploadSiteNcrEvidence } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const disciplines = ["Architectural", "Structural", "Mechanical", "Electrical", "Plumbing"];

export async function POST(request: Request, { params }: { params: Promise<{ contractId: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId } = await params;
  let body: FormData;
  try { body = await request.formData(); } catch { return NextResponse.json({ status: "invalid" }, { status: 422 }); }
  const allowed = ["commandId", "discipline", "file", "kind", "ncrId", "recordId"];
  const keys = [...body.keys()].sort();
  if (keys.join(",") !== allowed.join(",") || !UUID.test(contractId)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const kindValue = body.get("kind");
  const ncrValue = body.get("ncrId");
  const recordValue = body.get("recordId");
  const commandValue = body.get("commandId");
  const disciplineValue = body.get("discipline");
  const file = body.get("file");
  if (typeof kindValue !== "string" || typeof ncrValue !== "string" || typeof recordValue !== "string" || typeof commandValue !== "string" || typeof disciplineValue !== "string" || !(file instanceof File) || !UUID.test(ncrValue) || !UUID.test(recordValue) || !UUID.test(commandValue) || !["ncr", "response", "decision"].includes(kindValue) || (kindValue === "ncr" ? !disciplines.includes(disciplineValue) : disciplineValue !== "")) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const kind = kindValue as "ncr" | "response" | "decision";
  const result = await uploadSiteNcrEvidence(handle, { contractId, ncrId: ncrValue, kind, recordId: recordValue, discipline: disciplineValue || undefined, commandId: commandValue, file });
  const status = ({ uploaded: 201, unauthenticated: 401, denied: 403, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 } as Record<string, number>)[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
