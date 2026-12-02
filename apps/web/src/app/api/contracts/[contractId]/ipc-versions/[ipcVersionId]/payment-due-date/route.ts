import { NextResponse } from "next/server";

import { isUuid, sessionRead } from "@/server/onboarding/route-helpers";

export async function GET(request: Request, { params }: { params: Promise<{ contractId: string; ipcVersionId: string }> }) {
  const { contractId, ipcVersionId } = await params;
  if (!isUuid(contractId) || !isUuid(ipcVersionId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionRead(request, `/api/v1/contracts/${contractId}/ipc-versions/${ipcVersionId}/payment-due-date`);
}
