import { NextResponse } from "next/server";

import { readCookie, SESSION_COOKIE } from "@/server/auth/bff";
import { openSiteVoiceNote, VOICE_NOTE_RECORD_TYPES, type VoiceNoteRecordType } from "@/server/auth/site-voice-notes";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AUDIO = /^audio\/[a-z0-9.+-]+$/i;

/** Spec 302: plays one voice note of a sent record. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ contractId: string; recordType: string; recordId: string; fileVersionId: string }> },
) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, recordType, recordId, fileVersionId } = await params;
  if (
    ![contractId, recordId, fileVersionId].every((value) => UUID.test(value)) ||
    !VOICE_NOTE_RECORD_TYPES.includes(recordType as VoiceNoteRecordType)
  )
    return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const result = await openSiteVoiceNote(
    handle,
    contractId,
    recordType as VoiceNoteRecordType,
    recordId,
    fileVersionId,
  );
  if (result.status !== "ready") {
    const status = { unauthenticated: 401, denied: 403, inaccessible: 404, unavailable: 502 }[result.status];
    return NextResponse.json({ status: result.status }, { status });
  }
  const contentType = result.response.headers.get("content-type") ?? "";
  const headers: Record<string, string> = {
    "Content-Type": AUDIO.test(contentType) ? contentType : "application/octet-stream",
    "Content-Disposition": "inline; filename=voice-note",
    "Cache-Control": "private, no-store, max-age=0",
    "X-Content-Type-Options": "nosniff",
  };
  const length = result.response.headers.get("content-length");
  if (length && /^\d+$/.test(length)) headers["Content-Length"] = length;
  return new Response(result.response.body, { status: 200, headers });
}
