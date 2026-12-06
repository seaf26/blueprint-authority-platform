import { NextResponse } from "next/server";

import { isOneOf, sessionCommand, UUID } from "@/server/onboarding/route-helpers";

/** Records a printed comment register or review-time report in the activity log before the print dialog opens. */
export async function POST(request: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  if (!UUID.test(projectId)) return NextResponse.json({ status: "invalid" }, { status: 404 });
  return sessionCommand(request, `/api/v1/projects/${projectId}/design/exports`, {
    list: { check: isOneOf(["comments", "review-times"]) },
    format: { check: isOneOf(["print"]) },
    rowCount: { check: (value) => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 100000 },
  });
}
