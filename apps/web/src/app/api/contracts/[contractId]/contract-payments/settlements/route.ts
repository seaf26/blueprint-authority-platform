import { NextResponse } from "next/server";

import { isText, isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

const isAmount = (value: unknown) => Number.isSafeInteger(value) && (value as number) > 0;

/** The owner pays all or part of what certificates left unsettled, with a reason (spec 363). */
export async function POST(request: Request, { params }: { params: Promise<{ contractId: string }> }) {
  const { contractId } = await params;
  if (!isUuid(contractId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(request, `/api/v1/contracts/${contractId}/contract-payments/settlements/commands:approve`, {
    command_id: { check: isUuid },
    amount_minor: { check: isAmount },
    expected_unsettled_minor: { check: isAmount },
    reason: { check: isText(2000) },
  });
}
