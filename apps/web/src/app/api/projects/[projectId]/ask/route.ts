import { NextResponse } from "next/server";

import { readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE } from "@/server/auth/bff";
import { askYourProject, type ProjectAskTurn, projectAskAvailability } from "@/server/auth/site-assistant";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_STORE = { "Cache-Control": "private, no-store" };

/** Spec 353: whether "Ask your project" is on for this manager and project. */
export async function GET(request: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { projectId } = await params;
  if (!UUID.test(projectId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const result = await projectAskAvailability(handle, projectId);
  const status =
    ({ ready: 200, unauthenticated: 401, denied: 403, inaccessible: 404, unavailable: 502 } as Record<string, number>)[
      result.status
    ] ?? 502;
  return NextResponse.json(result, { status, headers: NO_STORE });
}

function turns(value: unknown): ProjectAskTurn[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 16) return null;
  const list: ProjectAskTurn[] = [];
  for (const turn of value) {
    if (
      typeof turn !== "object" ||
      turn === null ||
      (turn.role !== "person" && turn.role !== "assistant") ||
      typeof turn.text !== "string" ||
      !turn.text.trim() ||
      turn.text.length > 4000
    )
      return null;
    list.push({ role: turn.role, text: turn.text.trim() });
  }
  return list;
}

/** Spec 353: asks a read-only question about the project's site and progress records. Nothing is kept. */
export async function POST(request: Request, { params }: { params: Promise<{ projectId: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { projectId } = await params;
  if (!UUID.test(projectId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const body = await request.json().catch(() => null);
  const history = turns(body?.history);
  if (
    typeof body !== "object" ||
    body === null ||
    Object.keys(body).some((key) => !["question", "history", "locale"].includes(key)) ||
    typeof body.question !== "string" ||
    !body.question.trim() ||
    body.question.length > 500 ||
    history === null
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await askYourProject(handle, projectId, {
    question: body.question.trim(),
    history,
    locale: body.locale === "ar" ? "ar" : "en",
  });
  const status =
    (
      {
        ready: 200,
        unauthenticated: 401,
        denied: 403,
        inaccessible: 404,
        disabled: 404,
        declined: 422,
        "limit-reached": 429,
        busy: 503,
        unavailable: 502,
      } as Record<string, number>
    )[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: NO_STORE });
}
