import { NextResponse } from "next/server";

import {
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  respondToGradeDSiteNcr,
  SESSION_COOKIE,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request, { params }: { params: Promise<{ contractId: string; ncrId: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, ncrId } = await params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body) || !UUID.test(contractId) || !UUID.test(ncrId))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const value = body as Record<string, unknown>;
  const expected = [
    "actionTaken",
    "businessVersion",
    "commandId",
    "completedAt",
    "evidenceFileVersionIds",
    "responseBusinessVersion",
    "responseId",
  ];
  if (
    Object.keys(value).sort().join(",") !== expected.join(",") ||
    !UUID.test(String(value.commandId ?? "")) ||
    !UUID.test(String(value.responseId ?? "")) ||
    !Number.isSafeInteger(value.businessVersion) ||
    Number(value.businessVersion) < 1 ||
    !Number.isSafeInteger(value.responseBusinessVersion) ||
    Number(value.responseBusinessVersion) < 1 ||
    typeof value.actionTaken !== "string" ||
    value.actionTaken.trim() === "" ||
    typeof value.completedAt !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/.test(value.completedAt) ||
    !Array.isArray(value.evidenceFileVersionIds) ||
    value.evidenceFileVersionIds.length === 0 ||
    !value.evidenceFileVersionIds.every((id) => typeof id === "string" && UUID.test(id))
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await respondToGradeDSiteNcr(handle, {
    contractId,
    ncrId,
    commandId: value.commandId as string,
    businessVersion: Number(value.businessVersion),
    responseId: value.responseId as string,
    responseBusinessVersion: Number(value.responseBusinessVersion),
    actionTaken: value.actionTaken,
    completedAt: value.completedAt,
    evidenceFileVersionIds: value.evidenceFileVersionIds as string[],
  });
  const status =
    (
      {
        responded: 201,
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
