import { NextResponse } from "next/server";

import {
  freezeProjectDesignDiscipline,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DISCIPLINES = new Set(["architectural", "structural", "mep", "low-current", "civil"]);
type RouteContext = { params: Promise<{ projectId: string; discipline: string }> };

export async function POST(request: Request, { params }: RouteContext) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const sessionHandle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!sessionHandle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });

  const { projectId, discipline } = await params;
  if (!UUID.test(projectId) || !DISCIPLINES.has(discipline))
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
  if (
    Object.keys(input).some(
      (key) => key !== "record_id" && key !== "business_version" && key !== "concurrency_version",
    ) ||
    typeof input.record_id !== "string" ||
    !UUID.test(input.record_id) ||
    !Number.isSafeInteger(input.business_version) ||
    (input.business_version as number) < 1 ||
    !Number.isSafeInteger(input.concurrency_version) ||
    (input.concurrency_version as number) < 1
  ) {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }

  const result = await freezeProjectDesignDiscipline(sessionHandle, {
    projectId,
    discipline,
    recordId: input.record_id,
    businessVersion: input.business_version as number,
    concurrencyVersion: input.concurrency_version as number,
    commandId: crypto.randomUUID(),
  });
  const status =
    {
      frozen: 201,
      unauthenticated: 401,
      inaccessible: 404,
      conflict: 409,
      blocked: 422,
      invalid: 422,
      unavailable: 502,
      unsupported: 502,
    }[result.status] ?? 502;
  return NextResponse.json(
    { status: result.status, ...(result.status === "blocked" ? { blockers: result.blockers } : {}) },
    { status },
  );
}
