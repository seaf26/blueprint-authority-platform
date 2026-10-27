import { NextResponse } from "next/server";

import {
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
  submitProjectDesignRevisionDecision,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTIONS = new Set(["signoff", "approve", "reject"]);
type RouteContext = { params: Promise<{ projectId: string; drawingId: string; revisionId: string; action: string }> };

export async function POST(request: Request, { params }: RouteContext) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const sessionHandle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!sessionHandle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });

  const { projectId, drawingId, revisionId, action } = await params;
  if (!UUID.test(projectId) || !UUID.test(drawingId) || !UUID.test(revisionId) || !ACTIONS.has(action))
    return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json"))
    return NextResponse.json({ status: "invalid" }, { status: 415 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    return NextResponse.json({ status: "invalid" }, { status: 422 });

  const input = body as Record<string, unknown>;
  const isReject = action === "reject";
  const allowedKeys = isReject
    ? ["command_id", "business_version", "concurrency_version", "reason"]
    : ["command_id", "business_version", "concurrency_version"];
  if (
    Object.keys(input).some((key) => !allowedKeys.includes(key)) ||
    typeof input.command_id !== "string" ||
    !UUID.test(input.command_id) ||
    !Number.isSafeInteger(input.business_version) ||
    (input.business_version as number) < 1 ||
    !Number.isSafeInteger(input.concurrency_version) ||
    (input.concurrency_version as number) < 1 ||
    (isReject && (typeof input.reason !== "string" || input.reason.trim().length === 0 || input.reason.length > 2000))
  ) {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }

  const result = await submitProjectDesignRevisionDecision(sessionHandle, {
    projectId,
    drawingId,
    revisionId,
    action: action as "signoff" | "approve" | "reject",
    commandId: input.command_id,
    businessVersion: input.business_version as number,
    concurrencyVersion: input.concurrency_version as number,
    ...(isReject ? { reason: (input.reason as string).trim() } : {}),
  });
  const status =
    {
      submitted: 201,
      unauthenticated: 401,
      denied: 403,
      inaccessible: 404,
      conflict: 409,
      invalid: 422,
      unavailable: 502,
    }[result.status] ?? 502;
  return NextResponse.json({ status: result.status }, { status });
}
