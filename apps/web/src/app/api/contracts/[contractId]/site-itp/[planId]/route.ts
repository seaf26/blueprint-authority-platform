import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ contractId: string; planId: string }> };
const notFound = () => NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });

/** Save the draft plan's title and lines. The API checks every line and that BOQ lines belong to the contract. */
export async function PUT(request: Request, { params }: Context) {
  const { contractId, planId } = await params;
  if (!isUuid(contractId) || !isUuid(planId)) return notFound();
  return sessionCommand(
    request,
    `/api/v1/contracts/${contractId}/site/itp/${planId}`,
    {
      recordVersion: { check: (value) => Number.isInteger(value) && (value as number) >= 1 },
      title: { check: (value) => typeof value === "string" && value.trim().length > 0 && value.length <= 200 },
      lines: {
        check: (value) =>
          Array.isArray(value) &&
          value.length <= 300 &&
          value.every((line) => line !== null && typeof line === "object" && !Array.isArray(line)),
      },
    },
    "PUT",
  );
}
