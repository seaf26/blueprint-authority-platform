import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ projectId: string; sheetId: string }> };

/** Record that the sheet, as it is now, became this BOQ file in Project Documents (spec 358). */
export async function POST(request: Request, { params }: Context) {
  const { projectId, sheetId } = await params;
  if (!isUuid(projectId) || !isUuid(sheetId))
    return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(request, `/api/v1/projects/${projectId}/boq-sheets/${sheetId}/commands:issue`, {
    fileVersionId: { check: isUuid },
    recordVersion: { check: (value: unknown) => Number.isInteger(value) && (value as number) >= 1 },
  });
}
