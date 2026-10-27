import { NextResponse } from "next/server";

import { readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE, submitDailyProgressReport } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);
type Context = { params: Promise<{ contractId: string }> };

export async function POST(request: Request, { params }: Context) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId } = await params;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ status: "invalid" }, { status: 422 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const value = body as Record<string, unknown>;
  const expected = ["commandId", "completedActivities", "delays", "equipment", "issues", "labourCount", "ongoingActivities", "photoFileVersionIds", "reportDate", "reportId", "weather"];
  if (!UUID.test(contractId) || Object.keys(value).sort().join(",") !== expected.join(",") || !isUuid(value.commandId) || !isUuid(value.reportId) || typeof value.reportDate !== "string" || typeof value.weather !== "string" || (value.labourCount !== null && !Number.isSafeInteger(value.labourCount)) || !["equipment", "completedActivities", "ongoingActivities", "issues", "delays", "photoFileVersionIds"].every((key) => Array.isArray(value[key])) || !(value.photoFileVersionIds as unknown[]).every(isUuid)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await submitDailyProgressReport(handle, { contractId, reportId: value.reportId, commandId: value.commandId, reportDate: value.reportDate, weather: value.weather, labourCount: value.labourCount as number | null, equipment: value.equipment as string[], completedActivities: value.completedActivities as string[], ongoingActivities: value.ongoingActivities as string[], issues: value.issues as string[], delays: value.delays as string[], photoFileVersionIds: value.photoFileVersionIds as string[] });
  const status = ({ committed: 201, incomplete: 422, unauthenticated: 401, denied: 403, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 } as Record<string, number>)[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
