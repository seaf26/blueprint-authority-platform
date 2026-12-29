import { NextResponse } from "next/server";

import { isUuid, isVersion, sessionCommand, sessionRead } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ contractId: string; reportId: string }> };
const notFound = () => NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
const pathOf = (contractId: string, reportId: string) =>
  `/api/v1/contracts/${contractId}/site/daily-reports/${reportId}/machine-hours`;

/** Machine hours, fuel and operators kept with a daily report, for the contractor's own people (spec 375). */
export async function GET(request: Request, { params }: Context) {
  const { contractId, reportId } = await params;
  return isUuid(contractId) && isUuid(reportId) ? sessionRead(request, pathOf(contractId, reportId)) : notFound();
}

/** The report's author saves them before sending the report. The API checks every figure. */
export async function PUT(request: Request, { params }: Context) {
  const { contractId, reportId } = await params;
  if (!isUuid(contractId) || !isUuid(reportId)) return notFound();
  return sessionCommand(
    request,
    pathOf(contractId, reportId),
    { recordVersion: { check: isVersion }, machines: { check: Array.isArray } },
    "PUT",
  );
}
