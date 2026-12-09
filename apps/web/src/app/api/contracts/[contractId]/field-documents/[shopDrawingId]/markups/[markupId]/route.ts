import { callMarkupApi, markupPath } from "@/server/auth/field-drawing-markups";

import { answer, invalid, jsonBody, notFound, sessionHandle, validIds } from "../route-helpers";

type Params = { params: Promise<{ contractId: string; shopDrawingId: string; markupId: string }> };

/** Spec 348: replace the shapes of the caller's own draft. */
export async function PUT(request: Request, { params }: Params) {
  const session = sessionHandle(request, true);
  if (session.error) return session.error;
  const { contractId, shopDrawingId, markupId } = await params;
  if (!validIds(contractId, shopDrawingId, markupId)) return notFound();
  const body = await jsonBody(request);
  if (!body) return invalid();
  const path = markupPath(contractId, shopDrawingId, `/${encodeURIComponent(markupId)}`);
  return answer(await callMarkupApi(session.handle, path, "PUT", body), "markup");
}
