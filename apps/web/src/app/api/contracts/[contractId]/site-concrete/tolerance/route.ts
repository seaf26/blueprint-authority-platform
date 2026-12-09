import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ contractId: string }> };

/** Set or clear the over-contract tolerance % (spec 343). The API lets only the consultant's engineers do it. */
export async function PUT(request: Request, { params }: Context) {
  const { contractId } = await params;
  if (!isUuid(contractId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(
    request,
    `/api/v1/contracts/${contractId}/site/concrete/tolerance`,
    {
      recordVersion: { check: (value) => Number.isInteger(value) && (value as number) >= 0 },
      tolerancePercent: {
        check: (value) => value === null || (typeof value === "number" && value >= 0 && value <= 100),
      },
    },
    "PUT",
  );
}
