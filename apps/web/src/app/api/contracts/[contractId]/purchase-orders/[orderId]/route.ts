import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";
import { changeOrderFields } from "@/server/purchasing-fields";

type Context = { params: Promise<{ contractId: string; orderId: string }> };

/** Changes a purchase order; one already sent gets a new version (spec 382). */
export async function PUT(request: Request, { params }: Context) {
  const { contractId, orderId } = await params;
  if (!isUuid(contractId) || !isUuid(orderId))
    return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(
    request,
    `/api/v1/contracts/${contractId}/purchase-orders/${orderId}`,
    changeOrderFields,
    "PUT",
  );
}
