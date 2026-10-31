import { NextResponse } from "next/server";

import {
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  requestSiteTeamChange,
  SESSION_COOKIE,
  siteTeamChanges,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const statusCodes: Record<string, number> = {
  ready: 200,
  created: 201,
  unauthenticated: 401,
  denied: 403,
  inaccessible: 404,
  invalid: 422,
  conflict: 409,
  unavailable: 502,
};
type Context = { params: Promise<{ contractId: string }> };

export async function GET(request: Request, { params }: Context) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId } = await params;
  const result = await siteTeamChanges(handle, contractId);
  return NextResponse.json(result, {
    status: statusCodes[result.status] ?? 502,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function POST(request: Request, { params }: Context) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId } = await params;
  let value: unknown;
  try {
    value = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  if (!UUID.test(contractId) || !value || typeof value !== "object" || Array.isArray(value))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const body = value as Record<string, unknown>;
  if (
    Object.keys(body).sort().join(",") !==
      "changeType,commandId,cvFileVersionId,cvVersion,memberId,name,reason,replacesMemberId,role,teamVersion" ||
    ![body.commandId, body.cvFileVersionId, body.memberId].every((id) => typeof id === "string" && UUID.test(id)) ||
    !Number.isSafeInteger(body.cvVersion) ||
    !Number.isSafeInteger(body.teamVersion) ||
    !["addition", "replacement"].includes(body.changeType as string) ||
    (body.replacesMemberId !== null &&
      (typeof body.replacesMemberId !== "string" || !UUID.test(body.replacesMemberId))) ||
    (body.changeType === "addition" && body.replacesMemberId !== null) ||
    (body.changeType === "replacement" &&
      (typeof body.replacesMemberId !== "string" || body.replacesMemberId === body.memberId)) ||
    ![body.name, body.role, body.reason].every((field) => typeof field === "string" && field.trim().length > 0)
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await requestSiteTeamChange(handle, {
    contractId,
    commandId: body.commandId as string,
    memberId: body.memberId as string,
    teamVersion: body.teamVersion as number,
    cvFileVersionId: body.cvFileVersionId as string,
    cvVersion: body.cvVersion as number,
    name: (body.name as string).trim(),
    role: (body.role as string).trim(),
    reason: (body.reason as string).trim(),
    changeType: body.changeType as "addition" | "replacement",
    replacesMemberId: body.replacesMemberId as string | null,
  });
  return NextResponse.json(result, {
    status: statusCodes[result.status] ?? 502,
    headers: { "Cache-Control": "private, no-store" },
  });
}
