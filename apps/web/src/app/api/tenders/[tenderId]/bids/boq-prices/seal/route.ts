import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ tenderId: string }> };

/** Seal the priced BOQ as the company's financial envelope (spec 358 part 2). */
export async function POST(request: Request, { params }: Context) {
  const { tenderId } = await params;
  if (!isUuid(tenderId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(request, `/api/v1/tenders/${tenderId}/my-bid/boq-prices/commands:seal`, {
    commandId: { check: (value: unknown) => typeof value === "string" && /^[A-Za-z0-9._:-]{3,128}$/.test(value) },
    recordVersion: { check: (value: unknown) => Number.isInteger(value) && (value as number) >= 1 },
  });
}
