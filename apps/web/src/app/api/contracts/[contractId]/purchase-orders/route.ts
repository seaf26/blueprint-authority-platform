import { NextResponse } from "next/server";

import { isUuid, sessionCommand, sessionRead } from "@/server/onboarding/route-helpers";
import { createOrderFields } from "@/server/purchasing-fields";

type Context = { params: Promise<{ contractId: string }> };

/** Purchase orders (spec 382). The API answers the contractor's Directors and Buyers only. */
export async function GET(request: Request, { params }: Context) {
  const { contractId } = await params;
  if (!isUuid(contractId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionRead(request, `/api/v1/contracts/${contractId}/purchase-orders`);
}

export async function POST(request: Request, { params }: Context) {
  const { contractId } = await params;
  if (!isUuid(contractId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(request, `/api/v1/contracts/${contractId}/purchase-orders`, createOrderFields);
}
