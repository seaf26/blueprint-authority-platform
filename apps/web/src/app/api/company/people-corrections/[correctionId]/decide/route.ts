import { NextResponse } from "next/server";

import { isObject, isUuid, isVersion, sessionCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ correctionId: string }> };

/** The HR Officer answers a correction request (spec 368). */
export async function POST(request: Request, { params }: Context) {
  const { correctionId } = await params;
  if (!isUuid(correctionId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(request, `/api/v1/company/people-corrections/${correctionId}/commands:decide`, {
    decision: { check: isObject },
    recordVersion: { check: isVersion },
  });
}
