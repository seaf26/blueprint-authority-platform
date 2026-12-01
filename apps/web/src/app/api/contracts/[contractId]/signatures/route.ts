import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

export async function POST(request: Request, { params }: { params: Promise<{ contractId: string }> }): Promise<NextResponse> {
  const { contractId } = await params;
  if (!isUuid(contractId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(request, `/api/v1/contracts/${contractId}/signatures`, {
    content_digest: { check: (value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value) },
  });
}
