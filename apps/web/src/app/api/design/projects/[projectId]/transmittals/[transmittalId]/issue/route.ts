import { NextResponse } from "next/server";

import { issueProjectDesignTransmittal, readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type RouteContext = { params: Promise<{ projectId: string; transmittalId: string }> };

function responseFor(result: { status: string; [key: string]: unknown }) {
  const status = { issued: 201, unauthenticated: 401, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 }[result.status] ?? 502;
  return NextResponse.json(result, { status });
}

export async function POST(request: Request, { params }: RouteContext) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { projectId, transmittalId } = await params;
  if (!UUID.test(projectId) || !UUID.test(transmittalId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  if (!(request.headers.get("content-type") ?? "").toLowerCase().includes("application/json")) return NextResponse.json({ status: "invalid" }, { status: 415 });

  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ status: "invalid" }, { status: 422 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const input = body as Record<string, unknown>;
  const fileVersionIds = input.file_version_ids;
  if (
    Object.keys(input).some((key) => !["command_id", "expected_concurrency_version", "file_version_ids"].includes(key)) ||
    typeof input.command_id !== "string" || !UUID.test(input.command_id) ||
    !Number.isSafeInteger(input.expected_concurrency_version) || (input.expected_concurrency_version as number) < 1 ||
    !Array.isArray(fileVersionIds) || fileVersionIds.length < 1 || fileVersionIds.length > 100 ||
    fileVersionIds.some((id) => typeof id !== "string" || !UUID.test(id)) || new Set(fileVersionIds).size !== fileVersionIds.length
  ) return NextResponse.json({ status: "invalid" }, { status: 422 });

  return responseFor(await issueProjectDesignTransmittal(handle, {
    projectId,
    transmittalId,
    commandId: input.command_id,
    expectedConcurrencyVersion: input.expected_concurrency_version as number,
    fileVersionIds: fileVersionIds as string[],
  }));
}
