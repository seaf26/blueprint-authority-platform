import { NextResponse } from "next/server";

import { downloadSupplierOffer, readCookie, SESSION_COOKIE } from "@/server/auth/bff";
import { isUuid, sessionMultipartCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ contractId: string; priceRequestId: string; offerId: string }> };

const MAX_BYTES = 10 * 1024 * 1024;
const notFound = () => NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });

/** The supplier's own offer file (spec 364, part 4): for the contractor's Directors and Buyers only. */
export async function GET(request: Request, { params }: Context) {
  const { contractId, priceRequestId, offerId } = await params;
  if (!isUuid(contractId) || !isUuid(priceRequestId) || !isUuid(offerId)) return notFound();
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const result = await downloadSupplierOffer(handle, contractId, priceRequestId, offerId);
  if (result.status !== "ready") {
    const status = { unauthenticated: 401, denied: 403, inaccessible: 404, unavailable: 502 }[result.status];
    return NextResponse.json({ status: result.status }, { status, headers: { "Cache-Control": "private, no-store" } });
  }
  return new NextResponse(result.bytes, {
    headers: {
      "Content-Type": result.contentType,
      "Content-Disposition": result.contentDisposition,
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function POST(request: Request, { params }: Context) {
  const { contractId, priceRequestId, offerId } = await params;
  if (!isUuid(contractId) || !isUuid(priceRequestId) || !isUuid(offerId)) return notFound();
  return sessionMultipartCommand(
    request,
    `/api/v1/contracts/${contractId}/price-requests/${priceRequestId}/offers/${offerId}/file`,
    "file",
    MAX_BYTES,
    { commandId: isUuid },
  );
}
