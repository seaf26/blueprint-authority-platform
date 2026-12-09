import { NextResponse } from "next/server";

import { isUuid, sessionRead } from "@/server/onboarding/route-helpers";

/** Letterheads of the contract's Owner, Consultants and Contractor, for printing a site form. */
export async function GET(request: Request, { params }: { params: Promise<{ contractId: string }> }) {
  const { contractId } = await params;
  if (!isUuid(contractId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionRead(request, `/api/v1/contracts/${contractId}/letterhead`);
}
