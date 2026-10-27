import { NextResponse } from "next/server";

import {
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  resubmitSiteCorrection,
  SESSION_COOKIE,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);
const isPositiveSafeInteger = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 1;
type Context = { params: Promise<{ contractId: string; inspectionId: string }> };

export async function POST(request: Request, { params }: Context) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, inspectionId } = await params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const value = body as Record<string, unknown>;
  const keys = ["businessVersion", "commandId", "evidenceFileVersionIds"];
  const { commandId, businessVersion, evidenceFileVersionIds } = value;
  if (
    !UUID.test(contractId) ||
    !UUID.test(inspectionId) ||
    Object.keys(value).sort().join(",") !== keys.join(",") ||
    !isUuid(commandId) ||
    !isPositiveSafeInteger(businessVersion) ||
    !Array.isArray(evidenceFileVersionIds) ||
    evidenceFileVersionIds.length === 0 ||
    !evidenceFileVersionIds.every(isUuid) ||
    new Set(evidenceFileVersionIds).size !== evidenceFileVersionIds.length
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await resubmitSiteCorrection(handle, {
    contractId,
    inspectionId,
    commandId,
    businessVersion,
    evidenceFileVersionIds,
  });
  const status =
    (
      {
        committed: 201,
        unauthenticated: 401,
        denied: 403,
        inaccessible: 404,
        conflict: 409,
        invalid: 422,
        unavailable: 502,
      } as Record<string, number>
    )[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
