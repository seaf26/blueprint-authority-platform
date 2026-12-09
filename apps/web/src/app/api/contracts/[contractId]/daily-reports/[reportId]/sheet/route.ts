import { NextResponse } from "next/server";

import { isUuid, sessionCommand, sessionRead } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ contractId: string; reportId: string }> };
const notFound = () => NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
const isObject = (value: unknown) => value !== null && typeof value === "object" && !Array.isArray(value);

/** A daily report with its paper-form details and number (owner request 2026-12-08). Same readers as the report. */
export async function GET(request: Request, { params }: Context) {
  const { contractId, reportId } = await params;
  const url = new URL(request.url);
  const projectId = url.searchParams.get("projectId") ?? "";
  if (
    !isUuid(contractId) ||
    !isUuid(reportId) ||
    !isUuid(projectId) ||
    [...url.searchParams.keys()].some((key) => key !== "projectId")
  ) {
    return notFound();
  }
  return sessionRead(
    request,
    `/api/v1/contracts/${contractId}/site/daily-reports/${reportId}/sheet?projectId=${projectId}`,
  );
}

/** The report author saves the whole sheet while the report is unsaved or a draft. The API checks every field. */
export async function PUT(request: Request, { params }: Context) {
  const { contractId, reportId } = await params;
  if (!isUuid(contractId) || !isUuid(reportId)) return notFound();
  return sessionCommand(
    request,
    `/api/v1/contracts/${contractId}/site/daily-reports/${reportId}/sheet`,
    {
      recordVersion: { check: (value) => Number.isInteger(value) && (value as number) >= 0 },
      sheet: { check: isObject },
    },
    "PUT",
  );
}
