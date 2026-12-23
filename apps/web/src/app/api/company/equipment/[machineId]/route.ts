import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

const isObject = (value: unknown) => value !== null && typeof value === "object" && !Array.isArray(value);

/** Change one machine, or take it off the list (spec 367). */
export async function PUT(request: Request, { params }: { params: Promise<{ machineId: string }> }) {
  const { machineId } = await params;
  if (!isUuid(machineId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(
    request,
    `/api/v1/company/equipment/${machineId}`,
    { machine: { check: isObject }, recordVersion: { check: Number.isSafeInteger } },
    "PUT",
  );
}
