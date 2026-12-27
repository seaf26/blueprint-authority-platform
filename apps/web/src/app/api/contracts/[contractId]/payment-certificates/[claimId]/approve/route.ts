import { NextResponse } from "next/server";

import { isText, isUuid, isVersion, sessionCommand } from "@/server/onboarding/route-helpers";

/** The owner approves a payment certificate: the calculated amount, or a different one with a reason (spec 363). */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ contractId: string; claimId: string }> },
): Promise<NextResponse> {
  const { contractId, claimId } = await params;
  if (!isUuid(contractId) || !isUuid(claimId)) {
    return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  }
  return sessionCommand(request, `/api/v1/contracts/${contractId}/payment-certificates/${claimId}/commands:approve`, {
    command_id: { check: isUuid },
    expected_business_version: { check: isVersion },
    expected_concurrency_version: { check: isVersion },
    calculation_digest: { check: (value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value) },
    different_amount_minor: { check: (value) => Number.isSafeInteger(value) && (value as number) > 0, optional: true },
    reason: { check: isText(2000), optional: true },
    evidence_file_version_id: { check: isUuid, optional: true },
  });
}
