import { NextResponse } from "next/server";
import { hasValidSiteQualitySeverityLabelLength } from "@/lib/site-quality-label-length.mjs";

import {
  configureProjectSiteQualityAlertRule,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PRIVATE_HEADERS = { "Cache-Control": "private, no-store, max-age=0" };
type Context = { params: Promise<{ projectId: string }> };

export async function POST(request: Request, { params }: Context) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403, headers: PRIVATE_HEADERS });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401, headers: PRIVATE_HEADERS });
  const { projectId } = await params;
  if (!UUID.test(projectId)) return NextResponse.json({ status: "inaccessible" }, { status: 404, headers: PRIVATE_HEADERS });
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return NextResponse.json({ status: "invalid" }, { status: 415, headers: PRIVATE_HEADERS });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ status: "invalid" }, { status: 422, headers: PRIVATE_HEADERS }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ status: "invalid" }, { status: 422, headers: PRIVATE_HEADERS });
  const input = body as Record<string, unknown>;
  const labels = input.criticalSeverityLabels;
  const threshold = input.alertAboveCount;
  const normalizedLabels = Array.isArray(labels) ? labels.map((label) => typeof label === "string" ? label.toLocaleLowerCase("en-US") : "") : [];
  if (Object.keys(input).sort().join(",") !== "alertAboveCount,commandId,criticalSeverityLabels,expectedBusinessVersion"
    || typeof input.commandId !== "string" || !/^[A-Za-z0-9._:-]{3,128}$/.test(input.commandId)
    || !Number.isSafeInteger(input.expectedBusinessVersion) || Number(input.expectedBusinessVersion) < 0 || Number(input.expectedBusinessVersion) > 4_294_967_294
    || !(labels === null || (Array.isArray(labels) && labels.length > 0 && labels.length <= 20 && labels.every((label) => typeof label === "string" && label.trim() === label && label.length > 0 && hasValidSiteQualitySeverityLabelLength(label))
      && new Set(normalizedLabels).size === normalizedLabels.length))
    || !(threshold === null || (Number.isSafeInteger(threshold) && Number(threshold) >= 0 && Number(threshold) <= 1000000))
    || ((labels === null) !== (threshold === null))) return NextResponse.json({ status: "invalid" }, { status: 422, headers: PRIVATE_HEADERS });
  const result = await configureProjectSiteQualityAlertRule(handle, {
    projectId,
    commandId: input.commandId,
    expectedBusinessVersion: Number(input.expectedBusinessVersion),
    criticalSeverityLabels: labels as string[] | null,
    alertAboveCount: threshold as number | null,
  });
  const status = { saved: 200, unauthenticated: 401, denied: 403, forbidden: 403, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 }[String(result.status)] ?? 502;
  return NextResponse.json(result, { status, headers: PRIVATE_HEADERS });
}
