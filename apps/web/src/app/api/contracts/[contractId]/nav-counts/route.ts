import { NextResponse } from "next/server";

import { readCookie, SESSION_COOKIE, siteInspectionQueue } from "@/server/auth/bff";
import { isUuid } from "@/server/onboarding/route-helpers";
import { riskRegister } from "@/server/site-risks";

/**
 * Small counts for the sidebar badges on one contract. A count is `null` when the person cannot read that list,
 * so the sidebar shows no badge instead of a wrong zero.
 * - risks: risks still open or being watched (spec 344).
 * - inspections: inspections waiting in the queue, open or claimed.
 */
export async function GET(request: Request, { params }: { params: Promise<{ contractId: string }> }) {
  const { contractId } = await params;
  if (!isUuid(contractId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });

  const [register, queue] = await Promise.all([
    riskRegister(handle, contractId),
    siteInspectionQueue(handle, contractId),
  ]);
  const risks = register ? register.risks.filter((risk) => risk.status !== "closed").length : null;
  const inspections = queue.status === "ready" && queue.items ? queue.items.length : null;
  return NextResponse.json(
    { status: "ok", data: { risks, inspections } },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
