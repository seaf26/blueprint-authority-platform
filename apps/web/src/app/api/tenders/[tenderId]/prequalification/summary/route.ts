import { NextResponse } from "next/server";

import { readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE } from "@/server/auth/bff";
import { prequalSummaryAvailability, summarisePrequalAnswers } from "@/server/auth/site-assistant";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_STORE = { "Cache-Control": "private, no-store" };

/** Spec 354: whether the AI summary of pre-qualification answers is on for this evaluator and tender. */
export async function GET(request: Request, { params }: { params: Promise<{ tenderId: string }> }) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { tenderId } = await params;
  if (!UUID.test(tenderId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const result = await prequalSummaryAvailability(handle, tenderId);
  const status =
    ({ ready: 200, unauthenticated: 401, denied: 403, inaccessible: 404, unavailable: 502 } as Record<string, number>)[
      result.status
    ] ?? 502;
  return NextResponse.json(result, { status, headers: NO_STORE });
}

/** Spec 354: summarises one contractor's pre-qualification answers. Nothing is kept. */
export async function POST(request: Request, { params }: { params: Promise<{ tenderId: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { tenderId } = await params;
  if (!UUID.test(tenderId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const body = await request.json().catch(() => null);
  if (
    typeof body !== "object" ||
    body === null ||
    Object.keys(body).some((key) => !["registrationId", "locale"].includes(key)) ||
    typeof body.registrationId !== "string" ||
    !UUID.test(body.registrationId)
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await summarisePrequalAnswers(handle, tenderId, {
    registrationId: body.registrationId,
    locale: body.locale === "ar" ? "ar" : "en",
  });
  const status =
    (
      {
        ready: 200,
        unauthenticated: 401,
        denied: 403,
        inaccessible: 404,
        disabled: 404,
        "no-answers": 422,
        declined: 422,
        "limit-reached": 429,
        busy: 503,
        unavailable: 502,
      } as Record<string, number>
    )[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: NO_STORE });
}
