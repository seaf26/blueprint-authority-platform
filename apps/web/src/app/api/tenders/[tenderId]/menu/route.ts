import { NextResponse } from "next/server";

import { TENDER_PAGE_IDS, TENDER_PAGES } from "@/navigation/sidebar/tender-pages";
import { readCookie, SESSION_COOKIE } from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";
import { isUuid } from "@/server/onboarding/route-helpers";

/**
 * Which pages of one tender this person may open, for the side menu (UX plan step 3). Each page is proved by the same
 * API read the page itself makes; only page names travel back, never the records.
 */
export async function GET(request: Request, { params }: { params: Promise<{ tenderId: string }> }) {
  const { tenderId } = await params;
  if (!isUuid(tenderId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });

  const reads = [...new Set(TENDER_PAGE_IDS.map((id) => TENDER_PAGES[id].read))];
  const results = await Promise.all(
    reads.map(async (read) => {
      const result = await onboardingSessionRequest(handle, "GET", `/api/v1/tenders/${tenderId}/${read}`);
      return [read, result.status] as const;
    }),
  );
  if (results.some(([, status]) => status === "unauthenticated")) {
    return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  }
  const ok = new Set(results.filter(([, status]) => status === "ok").map(([read]) => read));
  // The letter of award page is written to the bidder ("awarded to your company"); the owner reads the award in the
  // opening session. A bidder is the one who can read their own prequalification.
  const bidder = ok.has(TENDER_PAGES.prequalification.read);
  const pages = TENDER_PAGE_IDS.filter((id) => ok.has(TENDER_PAGES[id].read) && (id !== "letterOfAward" || bidder));
  return NextResponse.json({ status: "ok", data: { pages } }, { headers: { "Cache-Control": "private, no-store" } });
}
