import { NextResponse } from "next/server";

import { isUuid, isVersion, sessionCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ paperId: string }> };

/** The HR Officer removes a paper added by mistake; its file and number are erased (spec 368). */
export async function POST(request: Request, { params }: Context) {
  const { paperId } = await params;
  if (!isUuid(paperId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(request, `/api/v1/company/people-papers/${paperId}/commands:remove`, {
    recordVersion: { check: isVersion },
  });
}
