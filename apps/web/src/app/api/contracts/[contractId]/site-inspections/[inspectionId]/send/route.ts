import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

/** The Resident Engineer sends a new inspection request to one site engineer (owner decision 11 Dec 2026). */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ contractId: string; inspectionId: string }> },
) {
  const { contractId, inspectionId } = await params;
  const commandId = request.headers.get("idempotency-key") ?? "";
  if (!isUuid(contractId) || !isUuid(inspectionId) || !isUuid(commandId))
    return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(
    request,
    `/api/v1/contracts/${contractId}/site/inspections/${inspectionId}/commands:send`,
    { targetAccountId: { check: isUuid } },
    "POST",
    { "Idempotency-Key": commandId },
  );
}
