import { NextResponse } from "next/server";

import { isUuid, sessionRead } from "@/server/onboarding/route-helpers";

// Spec 358 part 3: bid totals from the sealed priced sheets; every line for the chair and the procurement manager.
export async function GET(request: Request, { params }: { params: Promise<{ tenderId: string }> }) {
  const { tenderId } = await params;
  if (!isUuid(tenderId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionRead(request, `/api/v1/tenders/${tenderId}/opening-session/boq-comparison`);
}
