import { NextResponse } from "next/server";

import { isListOf, isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

/** Owner Finance records a verified bank transfer of an advance or settlement (spec 363). */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ contractId: string; paymentId: string }> },
) {
  const { contractId, paymentId } = await params;
  if (!isUuid(contractId) || !isUuid(paymentId)) {
    return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  }
  return sessionCommand(request, `/api/v1/contracts/${contractId}/contract-payments/${paymentId}/transfers`, {
    command_id: { check: isUuid },
    transfer_reference: {
      check: (value) => typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9._:/-]{2,127}$/.test(value),
    },
    amount_minor: { check: (value) => Number.isSafeInteger(value) && (value as number) > 0 },
    transferred_at: {
      check: (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/.test(value),
    },
    evidence_file_version_ids: { check: isListOf(isUuid, 1, 10) },
  });
}
