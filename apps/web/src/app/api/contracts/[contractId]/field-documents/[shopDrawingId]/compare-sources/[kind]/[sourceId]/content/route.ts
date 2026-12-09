import { NextResponse } from "next/server";

import { streamMarkupApi } from "@/server/auth/field-drawing-markups";

import { notFound, sessionHandle, validIds } from "../../../../markups/route-helpers";

type Params = { params: Promise<{ contractId: string; shopDrawingId: string; kind: string; sourceId: string }> };
const STATUS = { unauthenticated: 401, denied: 403, inaccessible: 404, unavailable: 502 } as const;

/** Spec 348 phase 6: the PDF of one compare source, passed on from the API as it is. */
export async function GET(request: Request, { params }: Params) {
  const session = sessionHandle(request, false);
  if (session.error) return session.error;
  const { contractId, shopDrawingId, kind, sourceId } = await params;
  if (!validIds(contractId, shopDrawingId, sourceId) || (kind !== "earlier" && kind !== "design")) return notFound();
  const path = `/api/v1/contracts/${encodeURIComponent(contractId)}/field-documents/${encodeURIComponent(shopDrawingId)}/compare-sources/${kind}/${encodeURIComponent(sourceId)}/content`;
  const result = await streamMarkupApi(session.handle, path);
  if (result.status !== "ready")
    return NextResponse.json(
      { status: result.status },
      { status: STATUS[result.status], headers: { "Cache-Control": "private, no-store" } },
    );
  const headers = new Headers({
    "Content-Type": "application/octet-stream",
    "Cache-Control": "private, no-store, max-age=0",
    Pragma: "no-cache",
    "X-Content-Type-Options": "nosniff",
  });
  const length = result.response.headers.get("content-length");
  if (length && /^\d+$/.test(length)) headers.set("Content-Length", length);
  return new Response(result.response.body, { status: 200, headers });
}
