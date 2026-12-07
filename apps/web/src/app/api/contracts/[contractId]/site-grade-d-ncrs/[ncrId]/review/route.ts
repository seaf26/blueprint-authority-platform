import { NextResponse } from "next/server";

import {
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  reviewGradeDSiteNcr,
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
    "businessVersion",
    "commandId",
    "decision",
    "decisionBusinessVersion",
    "decisionId",
    "furtherInstructions",
    "reason",
    "responseBusinessVersion",
    "responseId",
  ];
  const hasRedoInspectionRef = Object.hasOwn(value, "redoInspectionRef");
  const redoInspectionRef = value.redoInspectionRef as Record<string, unknown> | null;
  if (
    (Object.keys(value).sort().join(",") !== expected.join(",") &&
      (!hasRedoInspectionRef ||
        Object.keys(value).sort().join(",") !== [...expected, "redoInspectionRef"].sort().join(","))) ||
    !UUID.test(String(value.commandId ?? "")) ||
    !UUID.test(String(value.decisionId ?? "")) ||
    !UUID.test(String(value.responseId ?? "")) ||
    !Number.isSafeInteger(value.businessVersion) ||
    Number(value.businessVersion) < 1 ||
    !Number.isSafeInteger(value.responseBusinessVersion) ||
    Number(value.responseBusinessVersion) < 1 ||
    !Number.isSafeInteger(value.decisionBusinessVersion) ||
    Number(value.decisionBusinessVersion) < 1 ||
    typeof value.reason !== "string" ||
    !value.reason.trim() ||
    !["further-instructions", "closed"].includes(String(value.decision)) ||
    (value.decision === "further-instructions" &&
      (!value.furtherInstructions ||
        typeof value.furtherInstructions !== "string" ||
        !value.furtherInstructions.trim() ||
        hasRedoInspectionRef)) ||
    (value.decision === "closed" &&
      (value.furtherInstructions !== "" ||
        !redoInspectionRef ||
        Object.keys(redoInspectionRef).sort().join(",") !== "businessVersion,recordId,recordType" ||
        redoInspectionRef.recordType !== "inspection-request" ||
        !UUID.test(String(redoInspectionRef.recordId ?? "")) ||
        !Number.isSafeInteger(redoInspectionRef.businessVersion) ||
        Number(redoInspectionRef.businessVersion) < 1))
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await reviewGradeDSiteNcr(handle, {
    contractId,
    ncrId,
    commandId: value.commandId as string,
    businessVersion: Number(value.businessVersion),
    responseId: value.responseId as string,
    responseBusinessVersion: Number(value.responseBusinessVersion),
    decisionId: value.decisionId as string,
    decisionBusinessVersion: Number(value.decisionBusinessVersion),
    decision: value.decision as "further-instructions" | "closed",
    reason: value.reason,
    // Closing carries no instructions: the server session layer expects null there, the browser sends "".
    furtherInstructions: value.decision === "closed" ? null : (value.furtherInstructions as string | null),
    ...(redoInspectionRef
      ? {
          redoInspectionRef: {
            recordType: "inspection-request",
            recordId: String(redoInspectionRef.recordId),
            businessVersion: Number(redoInspectionRef.businessVersion),
          },
        }
      : {}),
  });
  const status =
    (
      {
        reviewed: 201,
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
