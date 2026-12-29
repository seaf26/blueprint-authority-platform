import { NextResponse } from "next/server";

import { type FieldSpec, isObject, isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

/** Moving or cancelling a planned service (spec 376). */
const STEPS: Record<string, FieldSpec> = { "change-day": { service: { check: isObject } }, cancel: {} };

export async function POST(request: Request, { params }: { params: Promise<{ serviceId: string; step: string }> }) {
  const { serviceId, step } = await params;
  if (!isUuid(serviceId) || !Object.hasOwn(STEPS, step)) {
    return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  }
  return sessionCommand(request, `/api/v1/company/equipment-services/${serviceId}/commands:${step}`, {
    recordVersion: { check: Number.isSafeInteger },
    ...STEPS[step],
  });
}
