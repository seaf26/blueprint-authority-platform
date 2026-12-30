import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";
import { offerFields } from "@/server/purchasing-fields";

type Context = { params: Promise<{ contractId: string; priceRequestId: string; offerId: string }> };

/** Types in what one supplier answered (spec 364, part 4). */
export async function PUT(request: Request, { params }: Context) {
  const { contractId, priceRequestId, offerId } = await params;
  if (!isUuid(contractId) || !isUuid(priceRequestId) || !isUuid(offerId))
    return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(
    request,
    `/api/v1/contracts/${contractId}/price-requests/${priceRequestId}/offers/${offerId}`,
    offerFields,
    "PUT",
  );
}
