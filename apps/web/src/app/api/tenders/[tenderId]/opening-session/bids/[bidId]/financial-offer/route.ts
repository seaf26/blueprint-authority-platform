import { NextResponse } from "next/server";

import { readCookie, SESSION_COOKIE } from "@/server/auth/bff";
import { onboardingSessionDownload } from "@/server/onboarding/onboarding-api";
import { isUuid } from "@/server/onboarding/route-helpers";

export async function GET(request: Request, { params }: { params: Promise<{ tenderId: string; bidId: string }> }) {
  const { tenderId, bidId } = await params;
  if (!isUuid(tenderId) || !isUuid(bidId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  return onboardingSessionDownload(handle, `/api/v1/tenders/${tenderId}/opening-session/bids/${bidId}/financial-offer`);
}
