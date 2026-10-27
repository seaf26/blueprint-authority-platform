import { NextResponse } from "next/server";

import {
  completeSiteMeetingAction,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);
const isVersion = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 1;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ contractId: string; meetingMinutesId: string; actionId: string }> },
) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, meetingMinutesId, actionId } = await params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const value = body as Record<string, unknown>;
  const expected = [
    "actionBusinessVersion",
    "commandId",
    "completionEvidenceFileVersionIds",
    "meetingMinutesBusinessVersion",
  ];
  if (
    ![contractId, meetingMinutesId, actionId].every((id) => UUID.test(id)) ||
    Object.keys(value).sort().join(",") !== expected.join(",") ||
    !isUuid(value.commandId) ||
    !isVersion(value.meetingMinutesBusinessVersion) ||
    !isVersion(value.actionBusinessVersion) ||
    !Array.isArray(value.completionEvidenceFileVersionIds) ||
    value.completionEvidenceFileVersionIds.length === 0 ||
    !value.completionEvidenceFileVersionIds.every(isUuid) ||
    new Set(value.completionEvidenceFileVersionIds).size !== value.completionEvidenceFileVersionIds.length
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await completeSiteMeetingAction(handle, {
    commandId: value.commandId,
    meetingMinutesId,
    meetingMinutesBusinessVersion: value.meetingMinutesBusinessVersion,
    actionId,
    actionBusinessVersion: value.actionBusinessVersion,
    completionEvidenceFileVersionIds: value.completionEvidenceFileVersionIds,
  });
  const status =
    (
      {
        committed: 201,
        replayed: 200,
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
