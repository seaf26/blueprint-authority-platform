import { NextResponse } from "next/server";

import {
  createTenderTechnicalRecommendation,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
  tenderTechnicalRecommendation,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Context = { params: Promise<{ tenderId: string }> };

export async function GET(request: Request, { params }: Context) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { tenderId } = await params;
  if (!UUID.test(tenderId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const result = await tenderTechnicalRecommendation(handle, tenderId);
  const status =
    { ready: 200, unauthenticated: 401, denied: 403, inaccessible: 404, unavailable: 502 }[result.status] ?? 502;
  return NextResponse.json(result, { status });
}

export async function POST(request: Request, { params }: Context) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { tenderId } = await params;
  if (!UUID.test(tenderId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json"))
    return NextResponse.json({ status: "invalid" }, { status: 415 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const input = body as Record<string, unknown>;
  if (
    Object.keys(input).some((key) => !["package_version", "configuration_version", "items"].includes(key)) ||
    !Number.isSafeInteger(input.package_version) ||
    !Number.isSafeInteger(input.configuration_version) ||
    !Array.isArray(input.items) ||
    input.items.length < 1 ||
    input.items.length > 100 ||
    input.items.some(
      (item) =>
        !item ||
        typeof item !== "object" ||
        Array.isArray(item) ||
        Object.keys(item).some(
          (key) =>
            ![
              "bid_id",
              "bid_version",
              "assessment_id",
              "assessment_version",
              "position",
              "disposition",
              "rationale",
            ].includes(key),
        ) ||
        typeof item.bid_id !== "string" ||
        !UUID.test(item.bid_id) ||
        typeof item.assessment_id !== "string" ||
        !UUID.test(item.assessment_id) ||
        !Number.isSafeInteger(item.bid_version) ||
        !Number.isSafeInteger(item.assessment_version) ||
        !Number.isSafeInteger(item.position) ||
        !["preferred", "alternative", "clarification_required"].includes(String(item.disposition)) ||
        typeof item.rationale !== "string" ||
        !item.rationale.trim(),
    )
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const commandId = request.headers.get("Idempotency-Key");
  if (!commandId || !/^[A-Za-z0-9._:-]{3,128}$/.test(commandId))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await createTenderTechnicalRecommendation(handle, {
    tenderId,
    commandId,
    packageVersion: input.package_version as number,
    configurationVersion: input.configuration_version as number,
    items: input.items as Array<Record<string, unknown>>,
  });
  const status =
    {
      created: 201,
      unauthenticated: 401,
      denied: 403,
      inaccessible: 404,
      conflict: 409,
      invalid: 422,
      unavailable: 502,
    }[result.status] ?? 502;
  return NextResponse.json(result, { status });
}
