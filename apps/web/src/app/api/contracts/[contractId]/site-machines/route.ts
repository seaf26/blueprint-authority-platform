import { NextResponse } from "next/server";

import { projectDateInputValue } from "@/lib/i18n/project-date";
import { isUuid, sessionRead } from "@/server/onboarding/route-helpers";

/** The machines on this site on one day (today when none is given), for the contractor's site team (spec 375). */
export async function GET(request: Request, { params }: { params: Promise<{ contractId: string }> }) {
  const { contractId } = await params;
  const date = new URL(request.url).searchParams.get("date") ?? projectDateInputValue("Africa/Cairo");
  if (!isUuid(contractId) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  }
  return sessionRead(request, `/api/v1/contracts/${contractId}/site/machines?date=${date}`);
}
