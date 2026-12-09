import { createItem } from "../../../../lib/offline/outbox.mjs";
import { savedOnSiteStep } from "./site-offline-items.mjs";

/**
 * Spec 347 phase 2: an inspection request saved on the phone with no signal, as outbox steps that repeat exactly what
 * the form sends online, with the same record id and keys: the photo upload (unless it already went), each voice note
 * not yet saved, then the request itself carrying the uploaded photo's file id.
 */
export function inspectionOutboxItem({
  contractId,
  inspectionId,
  uploadKey,
  photo,
  fileVersionId,
  photoFields,
  voiceNotes,
  commandUrl,
  command,
  label,
  now,
}) {
  const base = `/api/contracts/${encodeURIComponent(contractId)}`;
  const steps = [];
  let evidence = fileVersionId || null;
  if (!evidence) {
    if (!photo) throw new TypeError("an inspection request needs its photo");
    steps.push({
      url: `${base}/site-inspections/${inspectionId}/evidence`,
      idempotencyKey: uploadKey,
      form: [
        ["file", { blob: photo, filename: photo.name || "photo.jpg" }],
        ["workItemId", photoFields.workItemId],
        ["drawingId", photoFields.drawingId],
        ["drawingBusinessVersion", String(photoFields.drawingBusinessVersion)],
      ],
    });
    evidence = { $step: 0, $path: "fileVersionId" };
  }
  (voiceNotes ?? [])
    .filter((note) => !note.fileVersionId)
    .forEach((note, index) => {
      const kind = note.blob.type.split("/")[1] ?? "";
      const extension = ["mp4", "ogg"].includes(kind) ? kind : "webm";
      steps.push({
        url: `${base}/site-voice-notes/inspection-request/${encodeURIComponent(inspectionId)}`,
        idempotencyKey: note.id,
        form: [["file", { blob: note.blob, filename: `voice-note-${index + 1}.${extension}` }]],
      });
    });
  steps.push({ url: commandUrl, json: { ...command, evidenceFileVersionIds: [evidence] } });
  steps.push(savedOnSiteStep(contractId, "inspection-request", inspectionId, now));
  return createItem({ id: inspectionId, kind: "inspection-request", contractId, label, steps, now });
}

/** True when a failed send means "no signal" (the request never reached the server), not a server refusal. */
export function isOfflineError(error, online) {
  return online === false || error instanceof TypeError;
}
