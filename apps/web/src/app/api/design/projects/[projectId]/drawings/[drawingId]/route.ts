import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

type RouteContext = { params: Promise<{ projectId: string; drawingId: string }> };

const optionalText = (max: number) => (value: unknown) =>
  value === null || (typeof value === "string" && value.length <= max);
const requiredText = (max: number) => (value: unknown) =>
  typeof value === "string" && value.trim().length > 0 && value.length <= max;

/** Owner decision 16 Dec 2026: the designer or the consultant project director edits a drawing's details. */
export async function PUT(request: Request, { params }: RouteContext): Promise<NextResponse> {
  const { projectId, drawingId } = await params;
  if (!isUuid(projectId) || !isUuid(drawingId))
    return NextResponse.json({ status: "failed", code: "DRAWING_NOT_FOUND" }, { status: 404 });
  return sessionCommand(
    request,
    `/api/v1/projects/${projectId}/design/drawings/${drawingId}`,
    {
      expected_record_version: { check: (value) => Number.isSafeInteger(value) && (value as number) >= 1 },
      drawing_number: { check: requiredText(128) },
      title: { check: requiredText(255) },
      drawing_type: { check: requiredText(128) },
      scale: { check: optionalText(64), optional: true },
      sheet_size: { check: optionalText(32), optional: true },
      projection: {
        check: (value) => value === null || value === "first-angle" || value === "third-angle",
        optional: true,
      },
      cad_reference: { check: optionalText(128), optional: true },
    },
    "PUT",
  );
}
