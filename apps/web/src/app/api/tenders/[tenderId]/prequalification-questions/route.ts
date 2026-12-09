import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ tenderId: string }> };

/** Replace the tender's pre-qualification questions (spec 345); the API checks every question. */
export async function PUT(request: Request, { params }: Context) {
  const { tenderId } = await params;
  if (!isUuid(tenderId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(
    request,
    `/api/v1/tenders/${tenderId}/prequalification/questions`,
    {
      questions: { check: (value: unknown) => Array.isArray(value) && value.length <= 40 },
      recordVersion: { check: (value: unknown) => Number.isInteger(value) && (value as number) >= 0 },
    },
    "PUT",
  );
}
