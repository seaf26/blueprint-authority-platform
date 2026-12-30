import { NextResponse } from "next/server";

import { isUuid, sessionRead } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ contractId: string }> };

/** Library items a BOQ line can be linked to: names, units and materials, never a cost (spec 364). */
export async function GET(request: Request, { params }: Context) {
  const { contractId } = await params;
  if (!isUuid(contractId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionRead(request, `/api/v1/contracts/${contractId}/material-requests/library-items`);
}
