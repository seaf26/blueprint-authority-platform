import { NextResponse } from "next/server";

import { readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE } from "@/server/auth/bff";
import {
  listSiteVoiceNotes,
  uploadSiteVoiceNote,
  VOICE_NOTE_RECORD_TYPES,
  type VoiceNoteRecordType,
} from "@/server/auth/site-voice-notes";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BYTES = 5 * 1024 * 1024;
const STATUS = {
  unauthenticated: 401,
  denied: 403,
  inaccessible: 404,
  invalid: 422,
  "limit-reached": 422,
  conflict: 409,
  unavailable: 502,
} as const;

type Params = { params: Promise<{ contractId: string; recordType: string; recordId: string }> };

async function target({ params }: Params) {
  const { contractId, recordType, recordId } = await params;
  if (
    !UUID.test(contractId) ||
    !UUID.test(recordId) ||
    !VOICE_NOTE_RECORD_TYPES.includes(recordType as VoiceNoteRecordType)
  )
    return null;
  return { contractId, recordType: recordType as VoiceNoteRecordType, recordId };
}

/** Spec 302: voice notes of one sent inspection request or daily report. */
export async function GET(request: Request, context: Params) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const record = await target(context);
  if (!record) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const result = await listSiteVoiceNotes(handle, record.contractId, record.recordType, record.recordId);
  if (result.status !== "ready") return NextResponse.json({ status: result.status }, { status: STATUS[result.status] });
  return NextResponse.json({ status: "ready", notes: result.notes });
}

/** Spec 302: adds one voice note before the record is sent. */
export async function POST(request: Request, context: Params) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const record = await target(context);
  const commandId = request.headers.get("idempotency-key") ?? "";
  if (!record || !UUID.test(commandId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  const file = form.get("file");
  if (
    [...form.keys()].some((key) => key !== "file") ||
    !(file instanceof File) ||
    !file.type.startsWith("audio/") ||
    file.size === 0 ||
    file.size > MAX_BYTES
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await uploadSiteVoiceNote(
    handle,
    record.contractId,
    record.recordType,
    record.recordId,
    commandId,
    file,
  );
  if (result.status !== "ready") return NextResponse.json({ status: result.status }, { status: STATUS[result.status] });
  return NextResponse.json({ status: "ready", fileVersionId: result.fileVersionId }, { status: 201 });
}
