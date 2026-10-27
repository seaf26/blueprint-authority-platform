import { NextResponse } from "next/server";

import {
  issueSiteMeetingFollowUp,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);
const isDate = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
const isRef = <T extends string>(
  value: unknown,
  recordType: T,
): value is { recordType: T; recordId: string; businessVersion: number } =>
  Boolean(
    value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      (value as Record<string, unknown>).recordType === recordType &&
      isUuid((value as Record<string, unknown>).recordId) &&
      (value as Record<string, unknown>).businessVersion === 1,
  );

export async function POST(
  request: Request,
  { params }: { params: Promise<{ contractId: string; meetingMinutesId: string }> },
) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, meetingMinutesId } = await params;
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
    "actions",
    "agenda",
    "attendeeAccountIds",
    "commandId",
    "decisions",
    "issuedFileVersionIds",
    "meetingDate",
    "meetingMinutesRef",
    "meetingType",
    "requiredSignatureAccountIds",
    "supersedesMinutesRef",
  ];
  const actions = value.actions;
  if (
    ![contractId, meetingMinutesId].every((id) => UUID.test(id)) ||
    Object.keys(value).sort().join(",") !== expected.join(",") ||
    !isUuid(value.commandId) ||
    !isRef(value.meetingMinutesRef, "site-meeting-minutes") ||
    !isRef(value.supersedesMinutesRef, "site-meeting-minutes") ||
    value.supersedesMinutesRef.recordId !== meetingMinutesId ||
    typeof value.meetingType !== "string" ||
    !value.meetingType.trim() ||
    !isDate(value.meetingDate) ||
    typeof value.agenda !== "string" ||
    !value.agenda.trim() ||
    ![value.attendeeAccountIds, value.decisions, value.issuedFileVersionIds, value.requiredSignatureAccountIds].every(
      Array.isArray,
    ) ||
    !(value.attendeeAccountIds as unknown[]).every(isUuid) ||
    !(value.decisions as unknown[]).every((item) => typeof item === "string" && Boolean(item.trim())) ||
    ![value.issuedFileVersionIds, value.requiredSignatureAccountIds].every((items) =>
      (items as unknown[]).every(isUuid),
    ) ||
    !Array.isArray(actions) ||
    !actions.every((action) =>
      Boolean(
        action &&
          typeof action === "object" &&
          !Array.isArray(action) &&
          isRef((action as Record<string, unknown>).ref, "site-meeting-action") &&
          typeof (action as Record<string, unknown>).title === "string" &&
          Boolean(((action as Record<string, unknown>).title as string).trim()) &&
          isUuid((action as Record<string, unknown>).ownerAccountId) &&
          isDate((action as Record<string, unknown>).dueDate),
      ),
    )
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await issueSiteMeetingFollowUp(handle, {
    commandId: value.commandId,
    contractId,
    meetingMinutesRef: value.meetingMinutesRef,
    supersedesMinutesRef: value.supersedesMinutesRef,
    meetingType: value.meetingType.trim(),
    meetingDate: value.meetingDate,
    attendeeAccountIds: value.attendeeAccountIds as string[],
    agenda: value.agenda.trim(),
    decisions: (value.decisions as string[]).map((item) => item.trim()),
    actions: actions as {
      ref: { recordType: "site-meeting-action"; recordId: string; businessVersion: number };
      title: string;
      ownerAccountId: string;
      dueDate: string;
    }[],
    issuedFileVersionIds: value.issuedFileVersionIds as string[],
    requiredSignatureAccountIds: value.requiredSignatureAccountIds as string[],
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
