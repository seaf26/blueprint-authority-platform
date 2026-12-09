import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ buildupId: string }> };

/** Delete a price build-up (version-checked). */
export async function POST(request: Request, { params }: Context) {
  const { buildupId } = await params;
  if (!isUuid(buildupId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(request, `/api/v1/company/price-buildups/${buildupId}/commands:remove`, {
    recordVersion: { check: (value: unknown) => Number.isInteger(value) && (value as number) >= 1 },
  });
}
