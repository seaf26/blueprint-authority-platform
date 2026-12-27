import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

/** The owner approves returning one part of the retention (spec 363, part 5). */
export async function POST(request: Request, { params }: { params: Promise<{ contractId: string }> }) {
  const { contractId } = await params;
  if (!isUuid(contractId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(request, `/api/v1/contracts/${contractId}/contract-payments/retention/commands:approve`, {
    command_id: { check: isUuid },
    part: { check: (value) => value === "completion" || value === "rest" },
    expected_to_pay_minor: { check: (value) => Number.isSafeInteger(value) && (value as number) > 0 },
  });
}
