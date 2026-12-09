import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ tenderId: string }> };

/** Save this contractor's answers to the pre-qualification questions (spec 345); the API checks every answer. */
export async function PUT(request: Request, { params }: Context) {
  const { tenderId } = await params;
  if (!isUuid(tenderId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(
    request,
    `/api/v1/tenders/${tenderId}/prequalification/answers`,
    {
      answers: { check: (value: unknown) => value !== null && typeof value === "object" && !Array.isArray(value) },
      recordVersion: { check: (value: unknown) => Number.isInteger(value) && (value as number) >= 0 },
    },
    "PUT",
  );
}
