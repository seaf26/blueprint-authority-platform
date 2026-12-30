import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ contractId: string }> };

/** Links a BOQ line to a library item, or removes the link with null (spec 364). */
export async function PUT(request: Request, { params }: Context) {
  const { contractId } = await params;
  if (!isUuid(contractId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(
    request,
    `/api/v1/contracts/${contractId}/material-requests/boq-link`,
    {
      workItemId: { check: isUuid },
      rateItemId: { check: (value: unknown) => value === null || isUuid(value) },
      unitsConfirmed: { check: (value: unknown) => typeof value === "boolean" },
    },
    "PUT",
  );
}
