import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";
import { purchaseOrderSteps } from "@/server/purchasing-fields";

type Context = { params: Promise<{ contractId: string; orderId: string; step: string }> };

/** One step on a purchase order: approve or send back, send, email again, drop a change, close or cancel (spec 382). */
export async function POST(request: Request, { params }: Context) {
  const { contractId, orderId, step } = await params;
  if (!isUuid(contractId) || !isUuid(orderId) || !Object.hasOwn(purchaseOrderSteps, step))
    return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(
    request,
    `/api/v1/contracts/${contractId}/purchase-orders/${orderId}/commands:${step}`,
    purchaseOrderSteps[step],
  );
}
