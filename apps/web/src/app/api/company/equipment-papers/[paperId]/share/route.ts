import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

/** Show a paper to the Resident Engineer of the machine's contract, or stop (spec 367, owner decision 23 Dec 2026). */
export async function POST(request: Request, { params }: { params: Promise<{ paperId: string }> }) {
  const { paperId } = await params;
  if (!isUuid(paperId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(request, `/api/v1/company/equipment-papers/${paperId}/commands:share`, {
    recordVersion: { check: Number.isSafeInteger },
    shared: { check: (value: unknown) => typeof value === "boolean" },
  });
}
