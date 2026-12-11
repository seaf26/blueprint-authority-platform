import { NextResponse } from "next/server";

import { readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE } from "@/server/auth/bff";
import { boqRateSuggestionAvailability, suggestBoqRateItems } from "@/server/auth/site-assistant";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_STORE = { "Cache-Control": "private, no-store" };

/** Spec 355: whether AI rate-item suggestions are on for this build-up and person. */
export async function GET(request: Request, { params }: { params: Promise<{ buildupId: string }> }) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { buildupId } = await params;
  if (!UUID.test(buildupId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const result = await boqRateSuggestionAvailability(handle, buildupId);
  const status =
    ({ ready: 200, unauthenticated: 401, denied: 403, inaccessible: 404, unavailable: 502 } as Record<string, number>)[
      result.status
    ] ?? 502;
  return NextResponse.json(result, { status, headers: NO_STORE });
}

type Line = { line: number; ref: string | null; description: string; unit: string | null };

/** Only the line number, ref, description and unit go on: never quantities or rates (owner decision 11 Dec 2026). */
function linesFrom(value: unknown): Line[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > 150) return null;
  const lines: Line[] = [];
  for (const line of value) {
    if (
      typeof line !== "object" ||
      line === null ||
      Object.keys(line).some((key) => !["line", "ref", "description", "unit"].includes(key)) ||
      !Number.isSafeInteger(line.line) ||
      line.line < 0 ||
      line.line > 499 ||
      typeof line.description !== "string" ||
      !line.description.trim() ||
      line.description.length > 600 ||
      !(line.ref === null || line.ref === undefined || (typeof line.ref === "string" && line.ref.length <= 40)) ||
      !(line.unit === null || line.unit === undefined || (typeof line.unit === "string" && line.unit.length <= 20))
    )
      return null;
    lines.push({
      line: line.line,
      ref: line.ref?.trim() || null,
      description: line.description.trim(),
      unit: line.unit?.trim() || null,
    });
  }
  return new Set(lines.map((line) => line.line)).size === lines.length ? lines : null;
}

/** Spec 355: suggests the company's own rate-library items for BOQ lines. Nothing is saved. */
export async function POST(request: Request, { params }: { params: Promise<{ buildupId: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { buildupId } = await params;
  if (!UUID.test(buildupId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const body = await request.json().catch(() => null);
  const lines = linesFrom(body?.lines);
  if (
    typeof body !== "object" ||
    body === null ||
    Object.keys(body).some((key) => !["lines", "locale"].includes(key)) ||
    lines === null
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await suggestBoqRateItems(handle, buildupId, { lines, locale: body.locale === "ar" ? "ar" : "en" });
  const status =
    (
      {
        ready: 200,
        unauthenticated: 401,
        denied: 403,
        inaccessible: 404,
        disabled: 404,
        "empty-library": 422,
        declined: 422,
        "limit-reached": 429,
        busy: 503,
        unavailable: 502,
      } as Record<string, number>
    )[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: NO_STORE });
}
