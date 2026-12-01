import { NextResponse } from "next/server";

import { isOneOf, isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

export async function POST(request: Request, { params }: { params: Promise<{ tenderId: string }> }): Promise<NextResponse> {
  const { tenderId } = await params;
  if (!isUuid(tenderId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(request, `/api/v1/tenders/${tenderId}/letter-of-award/commands:respond`, {
    decision: { check: isOneOf(["accept", "decline"]) },
    reason: { check: (value) => value === null || (typeof value === "string" && value.length <= 2000), optional: true },
  });
}
