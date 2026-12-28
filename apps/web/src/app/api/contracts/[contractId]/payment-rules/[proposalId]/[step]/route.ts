import { NextResponse } from "next/server";

import { isText, isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

const STEPS = ["confirm", "refuse", "withdraw"];

/** The answer to prepared payment rules, on exactly the content that was shown (spec 363, part 6). */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ contractId: string; proposalId: string; step: string }> },
) {
  const { contractId, proposalId, step } = await params;
  if (!isUuid(contractId) || !isUuid(proposalId) || !STEPS.includes(step)) {
    return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  }
  return sessionCommand(
    request,
    `/api/v1/contracts/${contractId}/payment-rules/proposals/${proposalId}/commands:${step}`,
    {
      command_id: { check: isUuid },
      content_digest: { check: (value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value) },
      ...(step === "refuse" ? { reason: { check: isText(2000) } } : {}),
    },
  );
}
