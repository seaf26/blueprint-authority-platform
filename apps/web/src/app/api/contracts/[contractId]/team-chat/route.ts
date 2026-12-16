import { NextResponse } from "next/server";

import { isUuid, sessionRead } from "@/server/onboarding/route-helpers";

const notFound = () => NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });

/** The contract's team chat: only people who can open the contract get anything but 404 from the API. */
export async function GET(request: Request, { params }: { params: Promise<{ contractId: string }> }) {
  const { contractId } = await params;
  if (!isUuid(contractId)) return notFound();
  const url = new URL(request.url);
  const before = url.searchParams.get("before");
  // seen=1: the chat page has the newest messages on screen, so the person's own unread count is cleared.
  const seen = url.searchParams.get("seen");
  if (
    [...url.searchParams.keys()].some((key) => key !== "before" && key !== "seen") ||
    (before !== null && !isUuid(before)) ||
    (seen !== null && seen !== "1")
  ) {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  let query = "";
  if (before) query = `?before=${encodeURIComponent(before)}`;
  else if (seen) query = "?seen=1";
  return sessionRead(request, `/api/v1/contracts/${contractId}/team-chat${query}`);
}
