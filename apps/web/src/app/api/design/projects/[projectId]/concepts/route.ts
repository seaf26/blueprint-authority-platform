import { NextResponse } from "next/server";

import {
  projectDesignConceptHistory,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
  submitProjectDesignConcept,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PRIVATE_HEADERS = { "Cache-Control": "private, no-store, max-age=0" };
type RouteContext = { params: Promise<{ projectId: string }> };

function responseFor(result: { status: string; [key: string]: unknown }) {
  const status = { ready: 200, created: 201, replayed: 200, unauthenticated: 401, forbidden: 403, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 }[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: PRIVATE_HEADERS });
}

export async function GET(request: Request, { params }: RouteContext) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401, headers: PRIVATE_HEADERS });
  const { projectId } = await params;
  if (!UUID.test(projectId)) return NextResponse.json({ status: "inaccessible" }, { status: 404, headers: PRIVATE_HEADERS });
  return responseFor(await projectDesignConceptHistory(handle, projectId));
}

export async function POST(request: Request, { params }: RouteContext) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403, headers: PRIVATE_HEADERS });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401, headers: PRIVATE_HEADERS });
  const { projectId } = await params;
  if (!UUID.test(projectId)) return NextResponse.json({ status: "inaccessible" }, { status: 404, headers: PRIVATE_HEADERS });
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/form-data")) return NextResponse.json({ status: "invalid" }, { status: 415, headers: PRIVATE_HEADERS });
  let form: FormData;
  try { form = await request.formData(); } catch { return NextResponse.json({ status: "invalid" }, { status: 422, headers: PRIVATE_HEADERS }); }
  const commandId = form.get("command_id");
  const file = form.get("file");
  if ([...form.keys()].some((key) => key !== "command_id" && key !== "file") || typeof commandId !== "string" || !UUID.test(commandId) || !(file instanceof File) || file.size < 1) {
    return NextResponse.json({ status: "invalid" }, { status: 422, headers: PRIVATE_HEADERS });
  }
  return responseFor(await submitProjectDesignConcept(handle, { projectId, commandId, file }));
}
