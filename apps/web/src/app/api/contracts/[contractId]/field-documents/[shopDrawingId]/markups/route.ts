import { callMarkupApi, markupPath } from "@/server/auth/field-drawing-markups";

import { answer, invalid, jsonBody, notFound, sessionHandle, validIds } from "./route-helpers";

type Params = { params: Promise<{ contractId: string; shopDrawingId: string }> };

/** Spec 348: shared markups and the caller's own company's drafts on one field drawing. */
export async function GET(request: Request, { params }: Params) {
  const session = sessionHandle(request, false);
  if (session.error) return session.error;
  const { contractId, shopDrawingId } = await params;
  if (!validIds(contractId, shopDrawingId)) return notFound();
  return answer(await callMarkupApi(session.handle, markupPath(contractId, shopDrawingId), "GET"), "markups");
}

/** Spec 348: start a draft markup. */
export async function POST(request: Request, { params }: Params) {
  const session = sessionHandle(request, true);
  if (session.error) return session.error;
  const { contractId, shopDrawingId } = await params;
  if (!validIds(contractId, shopDrawingId)) return notFound();
  const body = await jsonBody(request);
  if (!body) return invalid();
  return answer(await callMarkupApi(session.handle, markupPath(contractId, shopDrawingId), "POST", body), "markup");
}
