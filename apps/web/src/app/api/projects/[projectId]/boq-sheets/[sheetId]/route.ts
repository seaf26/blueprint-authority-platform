import { NextResponse } from "next/server";

import { isUuid, sessionCommand, sessionRead } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ projectId: string; sheetId: string }> };

const isObject = (value: unknown) => value !== null && typeof value === "object" && !Array.isArray(value);
const notFound = () => NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });

/** One BOQ sheet with its sections and lines (spec 358). */
export async function GET(request: Request, { params }: Context) {
  const { projectId, sheetId } = await params;
  if (!isUuid(projectId) || !isUuid(sheetId)) return notFound();
  return sessionRead(request, `/api/v1/projects/${projectId}/boq-sheets/${sheetId}`);
}

/** Replace the sheet (version-checked). */
export async function PUT(request: Request, { params }: Context) {
  const { projectId, sheetId } = await params;
  if (!isUuid(projectId) || !isUuid(sheetId)) return notFound();
  return sessionCommand(
    request,
    `/api/v1/projects/${projectId}/boq-sheets/${sheetId}`,
    {
      sheet: { check: isObject },
      recordVersion: { check: (value: unknown) => Number.isInteger(value) && (value as number) >= 1 },
    },
    "PUT",
  );
}
