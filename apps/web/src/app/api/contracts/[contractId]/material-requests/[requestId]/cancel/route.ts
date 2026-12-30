import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";
import { isNote, isVersion } from "@/server/purchasing-fields";

type Context = { params: Promise<{ contractId: string; requestId: string }> };

/** Cancel a material request (spec 364). An approved one needs a reason. */
export async function POST(request: Request, { params }: Context) {
  const { contractId, requestId } = await params;
  if (!isUuid(contractId) || !isUuid(requestId))
    return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(request, `/api/v1/contracts/${contractId}/material-requests/${requestId}/commands:cancel`, {
    note: { check: isNote(1000) },
    recordVersion: { check: isVersion(1) },
  });
}
