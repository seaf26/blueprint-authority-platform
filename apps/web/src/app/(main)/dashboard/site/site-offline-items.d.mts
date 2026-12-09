import type { OutboxItem } from "@/lib/offline/outbox.mjs";

type Base = { contractId: string; label: string; now: Date };

export function ncrRaiseOutboxItem(
  input: Base & {
    ncrId: string;
    uploadKey: string;
    file: File | null;
    fileVersionId: string | null;
    command: Record<string, unknown> & { discipline: string };
  },
): OutboxItem;

export function ncrResponseOutboxItem(
  input: Base & {
    ncrId: string;
    ids: { responseId: string; commandId: string; uploadId: string; fileVersionId: string | null };
    file: File | null;
    command: Record<string, unknown>;
  },
): OutboxItem;

export function dailyReportOutboxItem(
  input: Base & {
    reportId: string;
    uploadKey: string;
    photo: File | null;
    photoFileVersionIds: string[];
    voiceNotes: Array<{ id: string; blob: Blob; fileVersionId?: string }>;
    sheet: { recordVersion: number; value: unknown } | null;
    command: Record<string, unknown>;
  },
): OutboxItem;
