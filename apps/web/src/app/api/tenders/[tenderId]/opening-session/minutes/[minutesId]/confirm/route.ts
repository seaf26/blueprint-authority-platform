import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

export async function POST(request: Request, { params }: { params: Promise<{ tenderId: string; minutesId: string }> }): Promise<NextResponse> {
  const { tenderId, minutesId } = await params;
  if (!isUuid(tenderId) || !isUuid(minutesId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(request, `/api/v1/tenders/${tenderId}/opening-session/minutes/${minutesId}/commands:confirm`);
}
