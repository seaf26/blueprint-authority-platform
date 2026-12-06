import { NextResponse } from "next/server";

import { isUuid, sessionRead } from "@/server/onboarding/route-helpers";

const notFound = () => NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });

/** The contract's team chat: only people who can open the contract get anything but 404 from the API. */
export async function GET(request: Request, { params }: { params: Promise<{ contractId: string }> }) {
  const { contractId } = await params;
  if (!isUuid(contractId)) return notFound();
  const url = new URL(request.url);
  const before = url.searchParams.get("before");
  if ([...url.searchParams.keys()].some((key) => key !== "before") || (before !== null && !isUuid(before))) {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  const query = before ? `?before=${encodeURIComponent(before)}` : "";
  return sessionRead(request, `/api/v1/contracts/${contractId}/team-chat${query}`);
}
