import { NextResponse } from "next/server";

import {
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
  uploadSiteRfiAnswerAttachment,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ contractId: string; rfiId: string; answerId: string }> },
) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, rfiId, answerId } = await params;
  let body: FormData;
  try {
    body = await request.formData();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  const entries = [...body.entries()];
  if (
    ![contractId, rfiId, answerId].every((value) => UUID.test(value)) ||
    entries.length !== 1 ||
    entries[0]?.[0] !== "file" ||
    typeof entries[0]?.[1] === "string"
  ) {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  const commandId = request.headers.get("Idempotency-Key");
  if (!commandId || !UUID.test(commandId)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await uploadSiteRfiAnswerAttachment(handle, {
    contractId,
    rfiId,
    answerId,
    commandId,
    file: entries[0][1],
  });
  const status =
    (
      {
        uploaded: 201,
        unauthenticated: 401,
        denied: 403,
        inaccessible: 404,
        conflict: 409,
        invalid: 422,
        unavailable: 502,
      } as Record<string, number>
    )[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
