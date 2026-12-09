import { NextResponse } from "next/server";

import { RISK_FIELDS } from "@/lib/site/risk-fields";
import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ contractId: string; riskId: string }> };

/** Change, close or reopen a risk (spec 344). The API decides who may. */
export async function PUT(request: Request, { params }: Context) {
  const { contractId, riskId } = await params;
  if (!isUuid(contractId) || !isUuid(riskId))
    return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(
    request,
    `/api/v1/contracts/${contractId}/site/risks/${riskId}`,
    { ...RISK_FIELDS, recordVersion: { check: (value: unknown) => Number.isInteger(value) && (value as number) >= 1 } },
    "PUT",
  );
}
