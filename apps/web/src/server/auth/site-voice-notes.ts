import "server-only";

import { getSessionCredentials, refreshTokens, rotateSession } from "./bff";
import { requestWithCurrentSession } from "./dashboard-data.mjs";

/** Spec 302: server-side calls for voice notes on Site inspection requests and daily reports. */

export const VOICE_NOTE_RECORD_TYPES = ["inspection-request", "daily-report"] as const;
export type VoiceNoteRecordType = (typeof VOICE_NOTE_RECORD_TYPES)[number];
export type VoiceNote = { fileVersionId: string; mediaType: string; recordedAt: string };

type Failure = { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function apiUrl(path: string) {
  const base = process.env.IDENTITY_API_BASE_URL;
  if (!base) throw new Error("IDENTITY_API_BASE_URL must be configured.");
  return new URL(path, base);
}

const dependencies = { getSessionCredentials, refreshTokens, rotateSession } as Parameters<
  typeof requestWithCurrentSession
>[1];

function notesPath(contractId: string, recordType: VoiceNoteRecordType, recordId: string) {
  return `/api/v1/contracts/${encodeURIComponent(contractId)}/site/voice-notes/${recordType}/${encodeURIComponent(recordId)}`;
}

function failure(status: number): Failure {
  if (status === 401) return { status: "unauthenticated" };
  if (status === 403) return { status: "denied" };
  if (status === 404) return { status: "inaccessible" };
  return { status: "unavailable" };
}

export async function listSiteVoiceNotes(
  handle: string,
  contractId: string,
  recordType: VoiceNoteRecordType,
  recordId: string,
): Promise<Failure | { status: "ready"; notes: VoiceNote[] }> {
  const result = await requestWithCurrentSession(handle, dependencies, (token) =>
    fetch(apiUrl(notesPath(contractId, recordType, recordId)), {
      method: "GET",
      cache: "no-store",
      redirect: "error",
      headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
    }),
  );
  if (result.status !== "response") return result;
  if (!result.response.ok) return failure(result.response.status);
  const data = (await result.response.json().catch(() => null))?.data;
  if (!Array.isArray(data)) return { status: "unavailable" };
  const notes = data.filter(
    (note): note is VoiceNote =>
      UUID.test(String(note?.fileVersionId)) &&
      typeof note?.mediaType === "string" &&
      typeof note?.recordedAt === "string",
  );
  return { status: "ready", notes };
}

export async function uploadSiteVoiceNote(
  handle: string,
  contractId: string,
  recordType: VoiceNoteRecordType,
  recordId: string,
  commandId: string,
  file: File,
): Promise<
  Failure | { status: "ready"; fileVersionId: string } | { status: "invalid" | "limit-reached" | "conflict" }
> {
  const result = await requestWithCurrentSession(handle, dependencies, (token) => {
    const body = new FormData();
    body.append("file", file, file.name || "voice-note");
    return fetch(apiUrl(notesPath(contractId, recordType, recordId)), {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      headers: { Accept: "application/json", Authorization: `Bearer ${token}`, "Idempotency-Key": commandId },
      body,
    });
  });
  if (result.status !== "response") return result;
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) {
    const code = (await result.response.json().catch(() => null))?.error?.code;
    return { status: code === "VOICE_NOTE_LIMIT_REACHED" ? "limit-reached" : "invalid" };
  }
  if (!result.response.ok) return failure(result.response.status);
  const fileVersionId = (await result.response.json().catch(() => null))?.data?.file_version_id;
  return UUID.test(String(fileVersionId)) ? { status: "ready", fileVersionId } : { status: "unavailable" };
}

export async function openSiteVoiceNote(
  handle: string,
  contractId: string,
  recordType: VoiceNoteRecordType,
  recordId: string,
  fileVersionId: string,
): Promise<Failure | { status: "ready"; response: Response }> {
  const result = await requestWithCurrentSession(handle, dependencies, (token) =>
    fetch(apiUrl(`${notesPath(contractId, recordType, recordId)}/${encodeURIComponent(fileVersionId)}`), {
      method: "GET",
      cache: "no-store",
      redirect: "error",
      headers: { Authorization: `Bearer ${token}` },
    }),
  );
  if (result.status !== "response") return result;
  if (!result.response.ok) return failure(result.response.status);
  return { status: "ready", response: result.response };
}
