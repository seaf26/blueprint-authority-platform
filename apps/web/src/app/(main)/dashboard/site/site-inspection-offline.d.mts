import type { OutboxItem } from "@/lib/offline/outbox.mjs";

export function inspectionOutboxItem(input: {
  contractId: string;
  inspectionId: string;
  uploadKey: string;
  photo: File | null;
  fileVersionId: string | null;
  photoFields: { workItemId: string; drawingId: string; drawingBusinessVersion: number };
  voiceNotes: Array<{ id: string; blob: Blob; fileVersionId?: string }>;
  commandUrl: string;
  command: Record<string, unknown>;
  label: string;
  now: Date;
}): OutboxItem;

export function isOfflineError(error: unknown, online: boolean): boolean;
