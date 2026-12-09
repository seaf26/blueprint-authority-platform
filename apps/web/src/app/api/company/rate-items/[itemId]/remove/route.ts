import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ itemId: string }> };

/** Delete one item of the company's rate library (version-checked). */
export async function POST(request: Request, { params }: Context) {
  const { itemId } = await params;
  if (!isUuid(itemId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(request, `/api/v1/company/rate-items/${itemId}/commands:remove`, {
    recordVersion: { check: (value: unknown) => Number.isInteger(value) && (value as number) >= 1 },
  });
}
