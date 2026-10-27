import { NextResponse } from "next/server";

import { readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE, submitSiteRfiQuestion } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);

export async function POST(request: Request, { params }: { params: Promise<{ contractId: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId } = await params;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ status: "invalid" }, { status: 422 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const value = body as Record<string, unknown>;
  const expected = ["attachmentFileVersionIds", "commandId", "drawingBusinessVersion", "drawingId", "question", "rfiId", "subject"];
  if (!UUID.test(contractId) || Object.keys(value).sort().join(",") !== expected.join(",") || !isUuid(value.commandId) || !isUuid(value.rfiId) || !isUuid(value.drawingId)
    || !Number.isSafeInteger(value.drawingBusinessVersion) || !Array.isArray(value.attachmentFileVersionIds) || !value.attachmentFileVersionIds.every(isUuid)
    || typeof value.subject !== "string" || typeof value.question !== "string") return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await submitSiteRfiQuestion(handle, {
    contractId,
    rfiId: value.rfiId as string,
    commandId: value.commandId as string,
    subject: value.subject as string,
    question: value.question as string,
    drawingId: value.drawingId as string,
    drawingBusinessVersion: value.drawingBusinessVersion as number,
    attachmentFileVersionIds: value.attachmentFileVersionIds as string[],
  });
  const status = ({ submitted: 201, unauthenticated: 401, denied: 403, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 } as Record<string, number>)[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
