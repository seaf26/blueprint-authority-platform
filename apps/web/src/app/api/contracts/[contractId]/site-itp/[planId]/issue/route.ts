import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ contractId: string; planId: string }> };
const notFound = () => NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });

/** Issue the draft plan; the previous issued version is kept as superseded. */
export async function POST(request: Request, { params }: Context) {
  const { contractId, planId } = await params;
  if (!isUuid(contractId) || !isUuid(planId)) return notFound();
  return sessionCommand(request, `/api/v1/contracts/${contractId}/site/itp/${planId}/commands:issue`, {
    recordVersion: { check: (value) => Number.isInteger(value) && (value as number) >= 1 },
  });
}
