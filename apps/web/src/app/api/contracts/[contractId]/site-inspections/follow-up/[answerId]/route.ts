import { NextResponse } from "next/server";

import {
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
  submitSiteRfiReinspection,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);
type Context = { params: Promise<{ contractId: string; answerId: string }> };

export async function POST(request: Request, { params }: Context) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, answerId } = await params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const value = body as Record<string, unknown>;
  const expected = [
    "activity",
    "commandId",
    "discipline",
    "drawingBusinessVersion",
    "drawingId",
    "evidenceFileVersionIds",
    "inspectionId",
    "inspectionType",
    "locationGrid",
    "rfiAnswerRef",
    "workItemId",
  ];
  const ncrRef = value.ncrRef;
  const rfiAnswerRef = value.rfiAnswerRef;
  const validNcrRef =
    ncrRef === undefined ||
    (ncrRef !== null &&
      typeof ncrRef === "object" &&
      !Array.isArray(ncrRef) &&
      Object.keys(ncrRef).sort().join(",") === "businessVersion,id" &&
      isUuid((ncrRef as Record<string, unknown>).id) &&
      Number.isSafeInteger((ncrRef as Record<string, unknown>).businessVersion) &&
      ((ncrRef as Record<string, unknown>).businessVersion as number) > 0);
  const validRfiAnswerRef =
    rfiAnswerRef !== null &&
    typeof rfiAnswerRef === "object" &&
    !Array.isArray(rfiAnswerRef) &&
    Object.keys(rfiAnswerRef).sort().join(",") === "businessVersion,id" &&
    (rfiAnswerRef as Record<string, unknown>).id === answerId &&
    Number.isSafeInteger((rfiAnswerRef as Record<string, unknown>).businessVersion) &&
    ((rfiAnswerRef as Record<string, unknown>).businessVersion as number) > 0;
  const keys = Object.keys(value).sort().join(",");
  if (
    !UUID.test(contractId) ||
    !UUID.test(answerId) ||
    ![expected.sort().join(","), [...expected, "ncrRef"].sort().join(",")].includes(keys) ||
    !validNcrRef ||
    !validRfiAnswerRef ||
    !isUuid(value.commandId) ||
    !isUuid(value.inspectionId) ||
    !isUuid(value.workItemId) ||
    !isUuid(value.drawingId) ||
    !Number.isSafeInteger(value.drawingBusinessVersion) ||
    !Array.isArray(value.evidenceFileVersionIds) ||
    !value.evidenceFileVersionIds.every(isUuid) ||
    typeof value.locationGrid !== "string" ||
    typeof value.activity !== "string" ||
    typeof value.discipline !== "string" ||
    !(value.inspectionType === "standard" || value.inspectionType === "complex")
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await submitSiteRfiReinspection(handle, {
    contractId,
    inspectionId: value.inspectionId as string,
    commandId: value.commandId as string,
    workItemId: value.workItemId as string,
    drawingId: value.drawingId as string,
    drawingBusinessVersion: value.drawingBusinessVersion as number,
    evidenceFileVersionIds: value.evidenceFileVersionIds as string[],
    locationGrid: value.locationGrid as string,
    activity: value.activity as string,
    discipline: value.discipline as string,
    inspectionType: value.inspectionType as "standard" | "complex",
    rfiAnswerRef: {
      id: (rfiAnswerRef as Record<string, unknown>).id as string,
      businessVersion: (rfiAnswerRef as Record<string, unknown>).businessVersion as number,
    },
    ...(ncrRef
      ? {
          ncrRef: {
            id: (ncrRef as Record<string, unknown>).id as string,
            businessVersion: (ncrRef as Record<string, unknown>).businessVersion as number,
          },
        }
      : {}),
  });
  const status =
    (
      {
        submitted: 201,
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
