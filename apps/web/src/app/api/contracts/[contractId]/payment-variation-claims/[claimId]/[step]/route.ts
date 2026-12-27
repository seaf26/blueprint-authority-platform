import { NextResponse } from "next/server";

import { isText, isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

const percent = {
  check: (value: unknown) => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 10000,
};
const reason = { check: isText(2000) };

/** The QS check, the RE certification and sending a variation claim back (spec 363, part 4). */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ contractId: string; claimId: string; step: string }> },
): Promise<NextResponse> {
  const { contractId, claimId, step } = await params;
  if (!isUuid(contractId) || !isUuid(claimId) || !["check", "certify", "send-back"].includes(step)) {
    return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  }
  return sessionCommand(
    request,
    `/api/v1/contracts/${contractId}/payment-variation-claims/${claimId}/commands:${step}`,
    step === "send-back" ? { reason } : { percent_basis_points: percent, reason: { ...reason, optional: true } },
  );
}
