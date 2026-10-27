import { NextResponse } from "next/server";

import {
  gradeSiteInspection,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Context = { params: Promise<{ contractId: string; inspectionId: string }> };
const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);
const isPositiveSafeInteger = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 1;
const isGrade = (value: unknown): value is "A" | "B" | "C" | "D" => ["A", "B", "C", "D"].includes(String(value));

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
  const baseKeys = [
    "businessVersion",
    "commandId",
    "drawingBusinessVersion",
    "drawingId",
    "grade",
    "inspectionPhotoFileVersionIds",
  ];
  const grade = value.grade;
  const keys = [
    ...baseKeys,
    ...(grade === "A" || grade === "B" ? ["verifiedQuantity"] : []),
    ...(grade === "A" ? [] : ["reason"]),
  ].sort();
  const photoIds = value.inspectionPhotoFileVersionIds;
  const commandId = value.commandId;
  const drawingId = value.drawingId;
  const businessVersion = value.businessVersion;
  const drawingBusinessVersion = value.drawingBusinessVersion;
  const reason = value.reason;
  const verifiedQuantity = value.verifiedQuantity;
  if (
    !UUID.test(contractId) ||
    !UUID.test(inspectionId) ||
    Object.keys(value).sort().join(",") !== keys.join(",") ||
    !isUuid(commandId) ||
    !isUuid(drawingId) ||
    !isPositiveSafeInteger(businessVersion) ||
    !isPositiveSafeInteger(drawingBusinessVersion) ||
    !isGrade(grade) ||
    (grade !== "A" && (typeof reason !== "string" || reason.trim() === "" || reason.length > 10000)) ||
    (grade === "A" && reason !== undefined) ||
    (["A", "B"].includes(String(grade)) &&
      (typeof verifiedQuantity !== "string" ||
        !/^\d{1,21}(?:\.\d{1,9})?$/.test(verifiedQuantity) ||
        Number(verifiedQuantity) <= 0)) ||
    !Array.isArray(photoIds) ||
    photoIds.length === 0 ||
    !photoIds.every(isUuid) ||
    new Set(photoIds).size !== photoIds.length
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });

  const result = await gradeSiteInspection(handle, {
    contractId,
    inspectionId,
    commandId,
    businessVersion,
    drawingId,
    drawingBusinessVersion,
    grade,
    ...(typeof reason === "string" ? { reason: reason.trim() } : {}),
    ...(typeof verifiedQuantity === "string" ? { verifiedQuantity } : {}),
    inspectionPhotoFileVersionIds: photoIds,
  });
  const status =
    {
      committed: 201,
      unauthenticated: 401,
      denied: 403,
      inaccessible: 404,
      conflict: 409,
      invalid: 422,
      unavailable: 502,
    }[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
