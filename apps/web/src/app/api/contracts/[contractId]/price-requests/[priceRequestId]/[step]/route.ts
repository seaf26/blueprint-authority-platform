import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";
import { priceRequestSteps } from "@/server/purchasing-fields";

type Context = { params: Promise<{ contractId: string; priceRequestId: string; step: string }> };

/** One step on a price request: more suppliers, reminder, choose, decide or cancel (spec 364, parts 4 and 5). */
export async function POST(request: Request, { params }: Context) {
  const { contractId, priceRequestId, step } = await params;
  if (!isUuid(contractId) || !isUuid(priceRequestId) || !Object.hasOwn(priceRequestSteps, step))
    return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(
    request,
    `/api/v1/contracts/${contractId}/price-requests/${priceRequestId}/commands:${step}`,
    priceRequestSteps[step],
  );
}
