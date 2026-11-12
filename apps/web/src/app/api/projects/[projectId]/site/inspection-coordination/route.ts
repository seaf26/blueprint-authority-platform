import { NextResponse } from "next/server";

import {
  readCookie,
  recordSiteInspectionCoordination,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
  siteInspectionCoordination,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Context = { params: Promise<{ projectId: string }> };

export async function GET(_request: Request, { params }: Context) {
  const handle = readCookie(_request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { projectId } = await params;
  if (!UUID.test(projectId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const result = await siteInspectionCoordination(handle, projectId);
  const status = { ready: 200, unauthenticated: 401, denied: 403, inaccessible: 404, unavailable: 502 }[
    result.status as "ready" | "unauthenticated" | "denied" | "inaccessible" | "unavailable"
  ] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request, { params }: Context) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { projectId } = await params;
  if (!UUID.test(projectId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const value = body as Record<string, unknown>;
  if (Object.keys(value).sort().join(",") !== "commandId,contractorInstructions,decisionType,inspectionRefs,reason"
    || !UUID.test((value.commandId as string) ?? "")
    || !["sequence", "joint-inspection", "release-condition"].includes(value.decisionType as string)
    || typeof value.reason !== "string" || !value.reason.trim() || value.reason.length > 4000
    || !Array.isArray(value.inspectionRefs) || value.inspectionRefs.length !== 2
    || !value.inspectionRefs.every((ref) => ref && typeof ref === "object" && !Array.isArray(ref)
      && Object.keys(ref).sort().join(",") === "businessVersion,recordId"
      && UUID.test(((ref as Record<string, unknown>).recordId as string) ?? "")
      && Number.isSafeInteger((ref as Record<string, unknown>).businessVersion)
      && ((ref as Record<string, unknown>).businessVersion as number) > 0)
    || !value.contractorInstructions || typeof value.contractorInstructions !== "object"
    || Array.isArray(value.contractorInstructions)
    || Object.entries(value.contractorInstructions).length !== 2
    || !Object.entries(value.contractorInstructions).every(([companyId, instruction]) =>
      UUID.test(companyId) && typeof instruction === "string" && Boolean(instruction.trim()) && instruction.length <= 2000))
    return NextResponse.json({ status: "invalid" }, { status: 422 });

  const result = await recordSiteInspectionCoordination(handle, projectId, {
    commandId: value.commandId as string,
    decisionType: value.decisionType as "sequence" | "joint-inspection" | "release-condition",
    reason: value.reason as string,
    inspectionRefs: value.inspectionRefs as Array<{ recordId: string; businessVersion: number }>,
    contractorInstructions: value.contractorInstructions as Record<string, string>,
  });
  const status = {
    recorded: 201,
    unauthenticated: 401,
    denied: 403,
    inaccessible: 404,
    conflict: 409,
    invalid: 422,
    unavailable: 502,
  }[result.status as "recorded" | "unauthenticated" | "denied" | "inaccessible" | "conflict" | "invalid" | "unavailable"] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
