import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

export async function POST(request: Request, { params }: { params: Promise<{ companyId: string }> }): Promise<NextResponse> {
  const { companyId } = await params;
  if (!isUuid(companyId)) return NextResponse.json({ status: "failed", code: "COMPANY_NOT_FOUND" }, { status: 404 });
  return sessionCommand(request, `/api/v1/platform/companies/${companyId}/subscription:activate`, {
    valid_until: { check: (value) => typeof value === "string" && Number.isFinite(Date.parse(value)) },
  });
}
