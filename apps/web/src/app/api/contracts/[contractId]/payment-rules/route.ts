import { NextResponse } from "next/server";

import { isObject, isUuid, isVersion, sessionCommand } from "@/server/onboarding/route-helpers";

/** The Procurement Manager prepares payment rules for a signed contract (spec 363, part 6). The API checks every answer. */
export async function POST(request: Request, { params }: { params: Promise<{ contractId: string }> }) {
  const { contractId } = await params;
  if (!isUuid(contractId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(request, `/api/v1/contracts/${contractId}/payment-rules/commands:prepare`, {
    command_id: { check: isUuid },
    expected_rules_version: { check: isVersion },
    rules: { check: isObject },
    starting_figures: { check: (value) => value === null || isObject(value) },
  });
}
