import { NextResponse } from "next/server";

import { isUuid, sessionCommand, UUID } from "@/server/onboarding/route-helpers";

/**
 * Records a printed tender award report in the project activity log before the print dialog opens (owner decision
 * 2026-12-06). The API checks that the caller can read the tender's opened opening session.
 */
export async function POST(request: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  if (!UUID.test(projectId)) return NextResponse.json({ status: "invalid" }, { status: 404 });
  return sessionCommand(request, `/api/v1/projects/${projectId}/exports`, {
    list: { check: (value) => value === "award-report" },
    tenderId: { check: isUuid },
    rowCount: { check: (value) => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 100000 },
  });
}
