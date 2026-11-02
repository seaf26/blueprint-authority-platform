import { NextResponse } from "next/server";

import {
  createTenderCommitteeClarificationRequest,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Context = { params: Promise<{ tenderId: string; bidId: string }> };

export async function POST(request: Request, { params }: Context) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { tenderId, bidId } = await params;
  if (!UUID.test(tenderId) || !UUID.test(bidId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const input = body as Record<string, unknown>;
  if (
    Object.keys(input).some(
      (key) =>
        ![
          "expected_concurrency_version",
          "package_version",
          "bid_version",
          "recipient",
          "content",
          "response_deadline",
        ].includes(key),
    ) ||
    !Number.isSafeInteger(input.expected_concurrency_version) ||
    !Number.isSafeInteger(input.package_version) ||
    !Number.isSafeInteger(input.bid_version) ||
    typeof input.recipient !== "string" ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.recipient) ||
    typeof input.content !== "string" ||
    !input.content.trim() ||
    !(input.response_deadline === null || typeof input.response_deadline === "string")
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const commandId = request.headers.get("Idempotency-Key");
  if (!commandId || !/^[A-Za-z0-9._:-]{3,128}$/.test(commandId))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await createTenderCommitteeClarificationRequest(handle, {
    tenderId,
    bidId,
    commandId,
    expectedConcurrencyVersion: input.expected_concurrency_version as number,
    packageVersion: input.package_version as number,
    bidVersion: input.bid_version as number,
    recipient: input.recipient,
    content: input.content,
    responseDeadline: input.response_deadline,
  });
  const status =
    {
      recorded: 202,
      unauthenticated: 401,
      denied: 403,
      inaccessible: 404,
      conflict: 409,
      invalid: 422,
      unavailable: 502,
    }[result.status] ?? 502;
  return NextResponse.json(
    { status: result.status === "recorded" ? "recorded" : result.status },
    { status, ...(result.status === "recorded" ? { headers: { "X-Request-Id": result.requestId } } : {}) },
  );
}
