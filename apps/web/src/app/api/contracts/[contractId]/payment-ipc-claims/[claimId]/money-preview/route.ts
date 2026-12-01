import { NextResponse } from "next/server";

import { isUuid, sessionRead } from "@/server/onboarding/route-helpers";

export async function GET(request: Request, { params }: { params: Promise<{ contractId: string; claimId: string }> }) {
  const { contractId, claimId } = await params;
  if (!isUuid(contractId) || !isUuid(claimId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionRead(request, `/api/v1/contracts/${contractId}/payment-ipc-claims/${claimId}/money-preview`);
}
