import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

/** The contractor claims a % done of an approved variation (spec 363, part 4). */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ contractId: string }> },
): Promise<NextResponse> {
  const { contractId } = await params;
  if (!isUuid(contractId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(request, `/api/v1/contracts/${contractId}/payment-variation-claims`, {
    command_id: { check: isUuid },
    variation_order_id: { check: isUuid },
    percent_basis_points: {
      check: (value) => Number.isInteger(value) && (value as number) > 0 && (value as number) <= 10000,
    },
  });
}
