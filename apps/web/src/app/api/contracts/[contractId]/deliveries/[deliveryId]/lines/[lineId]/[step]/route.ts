import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";
import { deliveryLineSteps } from "@/server/purchasing-fields";

type Context = { params: Promise<{ contractId: string; deliveryId: string; lineId: string; step: string }> };

/** Asks the consultant to inspect one material of a delivery, or undoes a line written down wrongly (spec 383). */
export async function POST(request: Request, { params }: Context) {
  const { contractId, deliveryId, lineId, step } = await params;
  if (!isUuid(contractId) || !isUuid(deliveryId) || !isUuid(lineId) || !Object.hasOwn(deliveryLineSteps, step))
    return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(
    request,
    `/api/v1/contracts/${contractId}/deliveries/${deliveryId}/lines/${lineId}/commands:${step}`,
    deliveryLineSteps[step],
  );
}
