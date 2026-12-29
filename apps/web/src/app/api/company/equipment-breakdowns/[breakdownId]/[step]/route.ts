import { NextResponse } from "next/server";

import { type FieldSpec, isObject, isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

/** What whoever looks after the list does about a stopped machine, and the one field each step carries (spec 376). */
const STEPS: Record<string, FieldSpec> = {
  plan: { plan: { check: isObject } },
  replace: { replacement: { check: isObject } },
  fix: { fix: { check: isObject } },
};

export async function POST(request: Request, { params }: { params: Promise<{ breakdownId: string; step: string }> }) {
  const { breakdownId, step } = await params;
  if (!isUuid(breakdownId) || !Object.hasOwn(STEPS, step)) {
    return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  }
  return sessionCommand(request, `/api/v1/company/equipment-breakdowns/${breakdownId}/commands:${step}`, {
    recordVersion: { check: Number.isSafeInteger },
    ...STEPS[step],
  });
}
