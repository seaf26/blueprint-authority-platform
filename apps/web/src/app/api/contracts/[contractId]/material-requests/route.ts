import { NextResponse } from "next/server";

import { isUuid, sessionCommand, sessionRead } from "@/server/onboarding/route-helpers";
import { materialRequestFields } from "@/server/purchasing-fields";

type Context = { params: Promise<{ contractId: string }> };

/** Material requests of the contractor company on this contract (spec 364). The API decides who sees and sends them. */
export async function GET(request: Request, { params }: Context) {
  const { contractId } = await params;
  if (!isUuid(contractId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionRead(request, `/api/v1/contracts/${contractId}/material-requests`);
}

export async function POST(request: Request, { params }: Context) {
  const { contractId } = await params;
  if (!isUuid(contractId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(request, `/api/v1/contracts/${contractId}/material-requests`, {
    ...materialRequestFields,
    requestId: { check: isUuid },
    savedOnPhoneAt: { check: (value: unknown) => typeof value === "string" && value.length <= 40, optional: true },
  });
}
