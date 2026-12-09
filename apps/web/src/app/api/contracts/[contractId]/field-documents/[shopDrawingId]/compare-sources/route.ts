import { callMarkupApi } from "@/server/auth/field-drawing-markups";

import { answer, notFound, sessionHandle, validIds } from "../markups/route-helpers";

type Params = { params: Promise<{ contractId: string; shopDrawingId: string }> };

/** Spec 348 phase 6: what this field drawing can be compared with. */
export async function GET(request: Request, { params }: Params) {
  const session = sessionHandle(request, false);
  if (session.error) return session.error;
  const { contractId, shopDrawingId } = await params;
  if (!validIds(contractId, shopDrawingId)) return notFound();
  const path = `/api/v1/contracts/${encodeURIComponent(contractId)}/field-documents/${encodeURIComponent(shopDrawingId)}/compare-sources`;
  return answer(await callMarkupApi(session.handle, path, "GET"), "sources");
}
