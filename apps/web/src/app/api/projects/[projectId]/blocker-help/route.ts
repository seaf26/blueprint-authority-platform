import { NextResponse } from "next/server";

import { readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE } from "@/server/auth/bff";
import { projectBlockerHelp } from "@/server/auth/blocker-help";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KIND = /^[a-z]+\.[a-z-]{3,58}$/;
type RouteContext = { params: Promise<{ projectId: string }> };

/** Owner decision 17 Dec 2026: why a blocker holds you, a link if you can fix it, else the fixer is told. */
export async function POST(request: Request, { params }: RouteContext) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const sessionHandle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!sessionHandle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { projectId } = await params;
  if (!UUID.test(projectId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const rawItems = body?.items;
  if (!body || !Array.isArray(rawItems) || rawItems.length === 0 || rawItems.length > 20 || typeof body.notify !== "boolean" || (body.urgent !== undefined && typeof body.urgent !== "boolean"))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const items: Array<{ kind: string; subjectId?: string }> = [];
  for (const raw of rawItems as Array<Record<string, unknown>>) {
    if (!raw || typeof raw.kind !== "string" || !KIND.test(raw.kind)) return NextResponse.json({ status: "invalid" }, { status: 422 });
    if (raw.subjectId !== undefined && (typeof raw.subjectId !== "string" || !UUID.test(raw.subjectId)))
      return NextResponse.json({ status: "invalid" }, { status: 422 });
    items.push(raw.subjectId ? { kind: raw.kind, subjectId: raw.subjectId as string } : { kind: raw.kind });
  }
  const result = await projectBlockerHelp(sessionHandle, projectId, {
    items,
    notify: body.notify,
    urgent: body.urgent === true,
    locale: body.locale === "ar" ? "ar" : "en",
  });
  const status = { ready: 200, unauthenticated: 401, inaccessible: 404, invalid: 422, unavailable: 502 }[result.status];
  return NextResponse.json(result, { status });
}
