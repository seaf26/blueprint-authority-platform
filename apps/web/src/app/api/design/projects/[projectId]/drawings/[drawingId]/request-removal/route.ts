import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

type RouteContext = { params: Promise<{ projectId: string; drawingId: string }> };

/** Owner decision 16 Dec 2026: ask to delete a drawing (the consultant project director's own request deletes at once). */
export async function POST(request: Request, { params }: RouteContext): Promise<NextResponse> {
  const { projectId, drawingId } = await params;
  if (!isUuid(projectId) || !isUuid(drawingId))
    return NextResponse.json({ status: "failed", code: "DRAWING_NOT_FOUND" }, { status: 404 });
  return sessionCommand(
    request,
    `/api/v1/projects/${projectId}/design/drawings/${drawingId}/commands/request-removal`,
    {
      expected_record_version: { check: (value) => Number.isSafeInteger(value) && (value as number) >= 1 },
      reason: { check: (value) => typeof value === "string" && value.trim().length > 0 && value.length <= 500 },
    },
  );
}
