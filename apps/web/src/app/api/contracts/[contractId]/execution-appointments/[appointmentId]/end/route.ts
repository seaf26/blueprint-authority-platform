import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

export async function POST(request: Request, { params }: { params: Promise<{ contractId: string; appointmentId: string }> }) {
  const { contractId, appointmentId } = await params;
  if (!isUuid(contractId) || !isUuid(appointmentId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(request, `/api/v1/contracts/${contractId}/execution-appointments/${appointmentId}/commands:end`);
}
