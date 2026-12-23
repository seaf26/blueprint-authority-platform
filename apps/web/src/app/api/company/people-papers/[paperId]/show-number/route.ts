import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ paperId: string }> };

/** Shows a paper's number to the HR Officer or the person; the opening is recorded (spec 368). */
export async function POST(request: Request, { params }: Context) {
  const { paperId } = await params;
  if (!isUuid(paperId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(request, `/api/v1/company/people-papers/${paperId}/commands:show-number`);
}
