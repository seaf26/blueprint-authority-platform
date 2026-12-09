import { callMarkupApi, markupPath } from "@/server/auth/field-drawing-markups";

import { answer, invalid, jsonBody, notFound, sessionHandle, validIds } from "../../../route-helpers";

type Params = { params: Promise<{ contractId: string; shopDrawingId: string; markupId: string; command: string }> };
const COMMANDS = ["share", "discard"];

/** Spec 348: share (freeze and show to every contract party) or discard the caller's own draft. */
export async function POST(request: Request, { params }: Params) {
  const session = sessionHandle(request, true);
  if (session.error) return session.error;
  const { contractId, shopDrawingId, markupId, command } = await params;
  if (!validIds(contractId, shopDrawingId, markupId) || !COMMANDS.includes(command)) return notFound();
  const body = await jsonBody(request);
  if (!body) return invalid();
  const path = markupPath(contractId, shopDrawingId, `/${encodeURIComponent(markupId)}/commands/${command}`);
  return answer(await callMarkupApi(session.handle, path, "POST", body), "markup");
}
