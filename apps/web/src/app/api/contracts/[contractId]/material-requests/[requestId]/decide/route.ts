import { NextResponse } from "next/server";

import { isOneOf, isUuid, sessionCommand } from "@/server/onboarding/route-helpers";
import { isNote, isVersion } from "@/server/purchasing-fields";

type Context = { params: Promise<{ contractId: string; requestId: string }> };

/** Approve a material request or send it back with a note (spec 364). The API refuses a person's own request. */
export async function POST(request: Request, { params }: Context) {
  const { contractId, requestId } = await params;
  if (!isUuid(contractId) || !isUuid(requestId))
    return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(request, `/api/v1/contracts/${contractId}/material-requests/${requestId}/commands:decide`, {
    decision: { check: isOneOf(["approve", "send-back"]) },
    note: { check: isNote(1000) },
    recordVersion: { check: isVersion(1) },
  });
}
