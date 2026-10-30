import { NextResponse } from "next/server";

import {
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  reviewSiteTeamChange,
  SESSION_COOKIE,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function POST(request: Request, { params }: { params: Promise<{ changeId: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { changeId } = await params;
  let value: unknown;
  try {
    value = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  if (!UUID.test(changeId) || !value || typeof value !== "object" || Array.isArray(value))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const body = value as Record<string, unknown>;
  if (
    Object.keys(body).sort().join(",") !== "commandId,cvVersion,decision,reason,teamVersion" ||
    typeof body.commandId !== "string" ||
    !UUID.test(body.commandId) ||
    !Number.isSafeInteger(body.teamVersion) ||
    !Number.isSafeInteger(body.cvVersion) ||
    !["approved", "rejected"].includes(String(body.decision)) ||
    typeof body.reason !== "string" ||
    !body.reason.trim()
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await reviewSiteTeamChange(handle, {
    changeId,
    commandId: body.commandId,
    teamVersion: body.teamVersion as number,
    cvVersion: body.cvVersion as number,
    decision: body.decision as "approved" | "rejected",
    reason: body.reason.trim(),
  });
  const status =
    (
      {
        recorded: 200,
        unauthenticated: 401,
        denied: 403,
        inaccessible: 404,
        invalid: 422,
        conflict: 409,
        unavailable: 502,
      } as Record<string, number>
    )[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
