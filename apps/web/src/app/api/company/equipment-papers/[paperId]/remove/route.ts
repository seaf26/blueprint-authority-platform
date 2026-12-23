import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

/** Take a paper off a machine; its sharing ends too (spec 367). */
export async function POST(request: Request, { params }: { params: Promise<{ paperId: string }> }) {
  const { paperId } = await params;
  if (!isUuid(paperId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(request, `/api/v1/company/equipment-papers/${paperId}/commands:remove`, {
    recordVersion: { check: Number.isSafeInteger },
  });
}
