import { NextResponse } from "next/server";

import {
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
  submitSiteContractorDrawing,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DISCIPLINES = ["Architectural", "Structural", "Mechanical", "Electrical", "Plumbing"] as const;
type Discipline = (typeof DISCIPLINES)[number];
type ParentReviewRef = { recordType: "site-contractor-drawing-review"; recordId: string; businessVersion: 1 };
type Context = { params: Promise<{ contractId: string }> };

function isParentReviewRef(value: unknown): value is ParentReviewRef {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const ref = value as Record<string, unknown>;
  return (
    Object.keys(ref).sort().join(",") === "businessVersion,recordId,recordType" &&
    ref.recordType === "site-contractor-drawing-review" &&
    typeof ref.recordId === "string" &&
    UUID.test(ref.recordId) &&
    Number.isSafeInteger(ref.businessVersion) &&
    ref.businessVersion === 1
  );
}

export async function POST(request: Request, { params }: Context) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId } = await params;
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
    "commandId",
    "designRevisionBusinessVersion",
    "designRevisionId",
    "discipline",
    "drawingId",
    "drawingNumber",
    "fileVersionId",
    "title",
  ];
  if (value.parentReviewRef !== undefined) expected.push("parentReviewRef");
  expected.sort();
  if (
    !UUID.test(contractId) ||
    Object.keys(value).sort().join(",") !== expected.join(",") ||
    typeof value.commandId !== "string" ||
    !UUID.test(value.commandId) ||
    typeof value.drawingId !== "string" ||
    !UUID.test(value.drawingId) ||
    typeof value.designRevisionId !== "string" ||
    !UUID.test(value.designRevisionId) ||
    !Number.isSafeInteger(value.designRevisionBusinessVersion) ||
    (value.designRevisionBusinessVersion as number) < 1 ||
    typeof value.fileVersionId !== "string" ||
    !UUID.test(value.fileVersionId) ||
    typeof value.discipline !== "string" ||
    !DISCIPLINES.includes(value.discipline as Discipline) ||
    typeof value.drawingNumber !== "string" ||
    value.drawingNumber.trim().length === 0 ||
    value.drawingNumber.length > 128 ||
    typeof value.title !== "string" ||
    value.title.trim().length === 0 ||
    value.title.length > 255 ||
    (value.parentReviewRef !== undefined && !isParentReviewRef(value.parentReviewRef))
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await submitSiteContractorDrawing(handle, {
    contractId,
    drawingId: value.drawingId,
    commandId: value.commandId,
    designRevisionId: value.designRevisionId,
    designRevisionBusinessVersion: value.designRevisionBusinessVersion as number,
    fileVersionId: value.fileVersionId,
    discipline: value.discipline as Discipline,
    drawingNumber: value.drawingNumber,
    title: value.title,
    ...(value.parentReviewRef ? { parentReviewRef: value.parentReviewRef } : {}),
  });
  const status =
    (
      {
        submitted: 201,
        unauthenticated: 401,
        denied: 403,
        inaccessible: 404,
        conflict: 409,
        "source-changed": 409,
        invalid: 422,
        unavailable: 502,
      } as Record<string, number>
    )[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
