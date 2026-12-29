import { NextResponse } from "next/server";

import { MAX_PAPER_BYTES } from "@/lib/company/equipment";
import {
  type FieldSpec,
  isObject,
  isText,
  isUuid,
  sessionCommand,
  sessionMultipartCommand,
} from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ bookingId: string; step: string }> };

/** The office steps of a booking and the one field each carries (spec 375). */
const STEPS: Record<string, FieldSpec> = {
  approve: { machineId: { check: isUuid } },
  refuse: { reason: { check: isText(300) } },
  "change-dates": { dates: { check: isObject } },
  send: {},
  cancel: {},
};

export async function POST(request: Request, { params }: Context) {
  const { bookingId, step } = await params;
  const path = `/api/v1/company/equipment-bookings/${bookingId}/commands:${step}`;
  if (isUuid(bookingId) && (step === "arrive" || step === "return")) {
    return sessionMultipartCommand(request, path, "photo", MAX_PAPER_BYTES, {
      record_version: (value) => /^[1-9]\d{0,8}$/.test(value),
      hour_meter: (value) => /^(\d{1,7}(\.\d)?)?$/.test(value),
      note: (value) => value.length <= 300,
    });
  }
  if (!isUuid(bookingId) || !Object.hasOwn(STEPS, step)) {
    return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  }
  return sessionCommand(request, path, { recordVersion: { check: Number.isSafeInteger }, ...STEPS[step] });
}
