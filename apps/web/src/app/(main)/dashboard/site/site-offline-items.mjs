import { createItem } from "../../../../lib/offline/outbox.mjs";

/**
 * Spec 347 phase 3: NCR raise, NCR response and a new daily report saved on the phone with no signal. Each repeats the
 * sends the form makes online, in the same order and with the same ids and keys, so a resend never files twice.
 */

const contractPath = (contractId) => `/api/contracts/${encodeURIComponent(contractId)}`;

/**
 * Spec 347 phase 5: the last step of every kept item tells the server when the work was saved on the phone. The
 * record has already arrived by then, so a refusal here (phone clock far off, time already kept) must not turn the
 * item into a draft: those answers count as done.
 */
export function savedOnSiteStep(contractId, recordType, recordId, now) {
  return {
    url: `${contractPath(contractId)}/site-saved-on-site/${recordType}/${encodeURIComponent(recordId)}`,
    json: { savedOnSiteAt: now.toISOString() },
    acceptStatuses: [404, 409, 422],
  };
}

/** The NCR evidence upload, exactly as the form sends it (the command id travels as a form field). */
function ncrEvidenceStep({ contractId, ncrId, kind, recordId, file, commandId, discipline }) {
  return {
    url: `${contractPath(contractId)}/site-ncrs/evidence`,
    form: [
      ["commandId", commandId],
      ["discipline", discipline ?? ""],
      ["file", { blob: file, filename: file.name || "evidence" }],
      ["kind", kind],
      ["ncrId", ncrId],
      ["recordId", recordId],
    ],
  };
}

/** Either the file id an earlier online try already got, or the answer of the upload step about to run. */
function evidence(fileVersionId, steps, upload) {
  if (fileVersionId) return fileVersionId;
  if (!upload) throw new TypeError("evidence file is required");
  steps.push(upload);
  return { $step: steps.length - 1, $path: "fileVersionId" };
}

function voiceNoteSteps(contractId, recordType, recordId, notes) {
  return (notes ?? [])
    .filter((note) => !note.fileVersionId)
    .map((note, index) => {
      const kind = note.blob.type.split("/")[1] ?? "";
      const extension = ["mp4", "ogg"].includes(kind) ? kind : "webm";
      return {
        url: `${contractPath(contractId)}/site-voice-notes/${recordType}/${encodeURIComponent(recordId)}`,
        idempotencyKey: note.id,
        form: [["file", { blob: note.blob, filename: `voice-note-${index + 1}.${extension}` }]],
      };
    });
}

export function ncrRaiseOutboxItem({ contractId, ncrId, uploadKey, file, fileVersionId, command, label, now }) {
  const steps = [];
  const fileId = evidence(
    fileVersionId,
    steps,
    file &&
      ncrEvidenceStep({
        contractId,
        ncrId,
        kind: "ncr",
        recordId: ncrId,
        file,
        commandId: uploadKey,
        discipline: command.discipline,
      }),
  );
  steps.push({
    url: `${contractPath(contractId)}/site-ncrs/raise`,
    json: { ...command, evidenceFileVersionIds: [fileId] },
  });
  steps.push(savedOnSiteStep(contractId, "ncr", ncrId, now));
  return createItem({ id: ncrId, kind: "ncr-raise", contractId, label, steps, now });
}

export function ncrResponseOutboxItem({ contractId, ncrId, ids, file, command, label, now }) {
  const steps = [];
  const fileId = evidence(
    ids.fileVersionId,
    steps,
    file &&
      ncrEvidenceStep({
        contractId,
        ncrId,
        kind: "response",
        recordId: ids.responseId,
        file,
        commandId: ids.uploadId,
      }),
  );
  steps.push({
    url: `${contractPath(contractId)}/site-ncrs/${encodeURIComponent(ncrId)}/respond`,
    json: { ...command, commandId: ids.commandId, responseId: ids.responseId, evidenceFileVersionIds: [fileId] },
  });
  steps.push(savedOnSiteStep(contractId, "ncr-response", ids.responseId, now));
  return createItem({ id: ids.responseId, kind: "ncr-response", contractId, label, steps, now });
}

export function dailyReportOutboxItem({
  contractId,
  reportId,
  uploadKey,
  photo,
  photoFileVersionIds,
  voiceNotes,
  sheet,
  machineHours = null,
  command,
  label,
  now,
}) {
  const base = contractPath(contractId);
  const steps = [];
  let photos = photoFileVersionIds ?? [];
  if (!photos.length && photo) {
    steps.push({
      url: `${base}/daily-reports/${reportId}/photos`,
      idempotencyKey: uploadKey,
      form: [
        ["file", { blob: photo, filename: photo.name || "photo.jpg" }],
        ["businessVersion", "1"],
      ],
    });
    photos = [{ $step: steps.length - 1, $path: "fileVersionId" }];
  }
  steps.push(...voiceNoteSteps(contractId, "daily-report", reportId, voiceNotes));
  if (sheet) {
    steps.push({
      url: `${base}/daily-reports/${encodeURIComponent(reportId)}/sheet`,
      method: "PUT",
      json: { recordVersion: sheet.recordVersion, sheet: sheet.value },
      // A first save of a new report's sheet that comes back "already saved" was this phone's own earlier save.
      acceptStatuses: sheet.recordVersion === 0 ? [409] : [],
    });
  }
  if (machineHours) {
    // Spec 375: the machines of the day, kept with the report and sent just before it.
    steps.push({
      url: `${base}/daily-reports/${encodeURIComponent(reportId)}/machine-hours`,
      method: "PUT",
      json: { recordVersion: machineHours.recordVersion, machines: machineHours.machines },
      acceptStatuses: machineHours.recordVersion === 0 ? [409] : [],
    });
  }
  steps.push({ url: `${base}/daily-reports/submit`, json: { ...command, photoFileVersionIds: photos } });
  steps.push(savedOnSiteStep(contractId, "daily-report", reportId, now));
  return createItem({ id: reportId, kind: "daily-report", contractId, label, steps, now });
}

/**
 * Spec 376: the exact fields of "a machine has stopped", sent now or later. The breakdown id comes from the phone, so a
 * second send of the same report changes nothing. `savedAt` is empty when it is sent at once.
 */
export function machineBreakdownFields({ breakdownId, machineId, contractId, note, photo, voice, savedAt = "" }) {
  const fields = [
    ["id", breakdownId],
    ["machine_id", machineId],
    ["contract_id", contractId ?? ""],
    ["note", note],
    ["saved_at", savedAt],
  ];
  if (photo) fields.push(["photo", { blob: photo, filename: photo.name || "photo.jpg" }]);
  if (voice) {
    const kind = voice.type.split("/")[1] ?? "";
    fields.push(["voice", { blob: voice, filename: `voice-note.${["mp4", "ogg"].includes(kind) ? kind : "webm"}` }]);
  }
  return fields;
}

/** The same report kept on the phone with no signal. The time it was kept travels with it. */
export function machineBreakdownOutboxItem({ label, now, ...report }) {
  return createItem({
    id: report.breakdownId,
    kind: "machine-breakdown",
    contractId: report.contractId,
    label,
    steps: [
      {
        url: "/api/company/equipment-breakdowns",
        form: machineBreakdownFields({ ...report, savedAt: now.toISOString() }),
      },
    ],
    now,
  });
}

/** Spec 364: a material request written with no signal. The request's own id makes a resend safe on the server. */
export function materialRequestOutboxItem({ contractId, command, label, now }) {
  return createItem({
    id: command.requestId,
    kind: "material-request",
    contractId,
    label,
    now,
    steps: [
      { url: `${contractPath(contractId)}/material-requests`, json: { ...command, savedOnPhoneAt: now.toISOString() } },
    ],
  });
}

/**
 * Spec 383: a delivery counted at the gate with no signal, then the photo of its note. The delivery's own id comes from
 * the phone, so a second send of the same truck changes nothing.
 */
export function purchaseDeliveryOutboxItem({ contractId, command, photo, label, now }) {
  const base = `${contractPath(contractId)}/deliveries`;
  const steps = [{ url: base, json: { ...command, savedOnSiteAt: now.toISOString() } }];
  if (photo)
    steps.push({
      url: `${base}/${encodeURIComponent(command.deliveryId)}/photo`,
      form: [
        ["commandId", command.deliveryId],
        ["file", { blob: photo, filename: photo.name || "delivery-note.jpg" }],
      ],
    });
  return createItem({ id: command.deliveryId, kind: "purchase-delivery", contractId, label, steps, now });
}
