import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

/** The Contractor Director confirms that a transfer arrived (spec 363). */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ contractId: string; transferId: string }> },
) {
  const { contractId, transferId } = await params;
  if (!isUuid(contractId) || !isUuid(transferId)) {
    return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  }
  return sessionCommand(
    request,
    `/api/v1/contracts/${contractId}/contract-payments/transfers/${transferId}/commands:confirm-receipt`,
    { command_id: { check: isUuid } },
  );
}
