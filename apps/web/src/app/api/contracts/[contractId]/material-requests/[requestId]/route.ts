import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";
import { isVersion, materialRequestFields } from "@/server/purchasing-fields";

type Context = { params: Promise<{ contractId: string; requestId: string }> };

/** The writer changes a request that was sent back and sends it again (spec 364). */
export async function PUT(request: Request, { params }: Context) {
  const { contractId, requestId } = await params;
  if (!isUuid(contractId) || !isUuid(requestId))
    return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(
    request,
    `/api/v1/contracts/${contractId}/material-requests/${requestId}`,
    { ...materialRequestFields, recordVersion: { check: isVersion(1) } },
    "PUT",
  );
}
