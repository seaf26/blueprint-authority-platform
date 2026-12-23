import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

/** A committee attendee agrees or disagrees with the chair's latest award recommendation. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ tenderId: string; recommendationId: string }> },
): Promise<NextResponse> {
  const { tenderId, recommendationId } = await params;
  if (!isUuid(tenderId) || !isUuid(recommendationId))
    return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(
    request,
    `/api/v1/tenders/${tenderId}/opening-session/recommendation/${recommendationId}/commands:answer`,
    {
      agrees: { check: (value) => typeof value === "boolean" },
      note: { check: (value) => value === null || (typeof value === "string" && value.length <= 2000), optional: true },
    },
  );
}
