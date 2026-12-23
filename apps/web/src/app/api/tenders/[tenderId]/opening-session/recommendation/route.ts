import { NextResponse } from "next/server";

import { isText, isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

/** Owner 19 Dec 2026: the committee chair recommends one opened bid for the award, with a reason. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ tenderId: string }> },
): Promise<NextResponse> {
  const { tenderId } = await params;
  if (!isUuid(tenderId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(request, `/api/v1/tenders/${tenderId}/opening-session/recommendation`, {
    bid_id: { check: isUuid },
    reason: { check: isText(2000) },
  });
}
