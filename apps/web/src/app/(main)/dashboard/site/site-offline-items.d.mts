import type { OutboxItem, OutboxStepInput } from "@/lib/offline/outbox.mjs";

type Base = { contractId: string; label: string; now: Date };

export function savedOnSiteStep(
  contractId: string,
  recordType: "inspection-request" | "daily-report" | "ncr" | "ncr-response",
  recordId: string,
  now: Date,
): OutboxStepInput;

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
    machineHours?: { recordVersion: number; machines: unknown[] } | null;
    command: Record<string, unknown>;
  },
): OutboxItem;

export type MachineBreakdownReport = {
  breakdownId: string;
  machineId: string;
  contractId: string | null;
  note: string;
  photo: File | null;
  voice: Blob | null;
  savedAt?: string;
};

export function machineBreakdownFields(
  report: MachineBreakdownReport,
): Array<[string, string | { blob: Blob; filename: string }]>;

export function machineBreakdownOutboxItem(
  input: Omit<MachineBreakdownReport, "contractId" | "savedAt"> & Base,
): OutboxItem;

export function materialRequestOutboxItem(
  input: Base & { command: Record<string, unknown> & { requestId: string } },
): OutboxItem;

export function purchaseDeliveryOutboxItem(
  input: Base & { command: Record<string, unknown> & { deliveryId: string }; photo: File | null },
): OutboxItem;
