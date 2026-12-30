import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";
import { attachDeliveryFields } from "@/server/purchasing-fields";

type Context = { params: Promise<{ contractId: string }> };

/** Links a delivery already typed on the Stock page to its order (spec 383). */
export async function POST(request: Request, { params }: Context) {
  const { contractId } = await params;
  if (!isUuid(contractId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(request, `/api/v1/contracts/${contractId}/deliveries/commands:attach`, attachDeliveryFields);
}
