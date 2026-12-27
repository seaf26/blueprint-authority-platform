import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

/** The owner approves the advance payment, with or without a guarantee letter (spec 363). */
export async function POST(request: Request, { params }: { params: Promise<{ contractId: string }> }) {
  const { contractId } = await params;
  if (!isUuid(contractId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(request, `/api/v1/contracts/${contractId}/contract-payments/advance/commands:approve`, {
    command_id: { check: isUuid },
    expected_to_pay_minor: { check: (value) => Number.isSafeInteger(value) && (value as number) > 0 },
    guarantee_file_version_id: { check: isUuid, optional: true },
  });
}
