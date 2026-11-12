import { NextResponse } from "next/server";

import {
  configureProjectDesignConceptGate,
  projectDesignConceptGate,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PRIVATE_HEADERS = { "Cache-Control": "private, no-store, max-age=0" };
type RouteContext = { params: Promise<{ projectId: string }> };

function responseFor(result: { status: string; [key: string]: unknown }) {
  const status = {
    ready: 200,
    saved: 200,
    unauthenticated: 401,
    forbidden: 403,
    inaccessible: 404,
    conflict: 409,
    invalid: 422,
    unavailable: 502,
  }[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: PRIVATE_HEADERS });
}

export async function GET(_request: Request, { params }: RouteContext) {
  const handle = readCookie(_request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401, headers: PRIVATE_HEADERS });
  const { projectId } = await params;
  if (!UUID.test(projectId)) return NextResponse.json({ status: "inaccessible" }, { status: 404, headers: PRIVATE_HEADERS });
  return responseFor(await projectDesignConceptGate(handle, projectId));
}

export async function POST(request: Request, { params }: RouteContext) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) {
    return NextResponse.json({ status: "invalid" }, { status: 403, headers: PRIVATE_HEADERS });
  }
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401, headers: PRIVATE_HEADERS });
  const { projectId } = await params;
  if (!UUID.test(projectId)) return NextResponse.json({ status: "inaccessible" }, { status: 404, headers: PRIVATE_HEADERS });
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    return NextResponse.json({ status: "invalid" }, { status: 415, headers: PRIVATE_HEADERS });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422, headers: PRIVATE_HEADERS });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ status: "invalid" }, { status: 422, headers: PRIVATE_HEADERS });
  }
  const input = body as Record<string, unknown>;
  const allowedKeys = new Set(["enabled", "expected_settings_version", "command_id"]);
  if (
    Object.keys(input).some((key) => !allowedKeys.has(key)) ||
    !(input.enabled === null || typeof input.enabled === "boolean") ||
    !Number.isSafeInteger(input.expected_settings_version) || (input.expected_settings_version as number) < 0 ||
    typeof input.command_id !== "string" || !UUID.test(input.command_id)
  ) {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }

  return responseFor(await configureProjectDesignConceptGate(handle, {
    projectId,
    enabled: input.enabled,
    expectedSettingsVersion: input.expected_settings_version as number,
    commandId: input.command_id,
  }));
}
