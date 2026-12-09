import { NextResponse } from "next/server";

import { RISK_FIELDS } from "@/lib/site/risk-fields";
import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ contractId: string }> };

/** Raise a risk on the contract (spec 344). */
export async function POST(request: Request, { params }: Context) {
  const { contractId } = await params;
  if (!isUuid(contractId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(request, `/api/v1/contracts/${contractId}/site/risks`, RISK_FIELDS);
}
