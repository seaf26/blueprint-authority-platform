import { NextResponse } from "next/server";

import { isUuid, sessionMultipartCommand } from "@/server/onboarding/route-helpers";

/** Adds a guarantee letter or the bank proof of a transfer (spec 363). */
export async function POST(request: Request, { params }: { params: Promise<{ contractId: string }> }) {
  const { contractId } = await params;
  const commandId = request.headers.get("Idempotency-Key");
  if (!isUuid(contractId) || !isUuid(commandId)) {
    return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  }
  return sessionMultipartCommand(
    request,
    `/api/v1/contracts/${contractId}/contract-payments/files`,
    "file",
    20 * 1024 * 1024,
    { purpose: (value) => value === "guarantee" || value === "transfer" },
    { headers: { "Idempotency-Key": commandId as string } },
  );
}
