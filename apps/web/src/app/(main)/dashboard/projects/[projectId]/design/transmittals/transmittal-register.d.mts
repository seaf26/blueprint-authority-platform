export type TransmittalStage = "draft" | "awaiting-receipt" | "under-review" | "decided";
export type TransmittalDiscipline = "architectural" | "structural" | "mep" | "low-current" | "civil";
export type TransmittalViewerSide = "owner" | "consultant";

export type TransmittalSummary = {
  id: string;
  issueNumber: string | null;
  stage: TransmittalStage;
  consultantLabel: string;
  recipientLabel: string;
  disciplines: TransmittalDiscipline[];
  drawingCount: number;
  hiddenDrawingCount: number;
  decidedDrawingCount: number;
  sentAt: string | null;
  receivedAt: string | null;
  reviewDueAt: string | null;
  overdue: boolean;
};

export type TransmittalDocument = {
  revisionId: string;
  drawingId: string;
  drawingNumber: string | null;
  title: string | null;
  discipline: TransmittalDiscipline;
  revisionCode: string;
  currentStatus: string | null;
};

export type TransmittalRecord = TransmittalSummary & {
  createdAt: string;
  createdByLabel: string;
  issuedByLabel: string | null;
  receivedByLabel: string | null;
  hasCoverLetter: boolean;
  documents: TransmittalDocument[];
  reviewers: { label: string; assignedAt: string | null }[];
};

export type TransmittalFilters = { stage: TransmittalStage | null; discipline: TransmittalDiscipline | null };

export const TRANSMITTAL_STAGES: readonly TransmittalStage[];
export const TRANSMITTAL_DISCIPLINES: readonly TransmittalDiscipline[];
export function parseTransmittalSummary(value: unknown): TransmittalSummary | null;
export function parseTransmittalRegister(
  value: unknown,
): {
  projectId: string;
  viewerSide: TransmittalViewerSide;
  canCompose: boolean;
  items: TransmittalSummary[];
  truncated: boolean;
} | null;
export function parseTransmittalRecord(
  value: unknown,
): { projectId: string; viewerSide: TransmittalViewerSide; transmittal: TransmittalRecord } | null;
export function transmittalFilters(
  query: Record<string, string | string[] | undefined> | undefined,
): TransmittalFilters;
export function filterTransmittals(items: TransmittalSummary[], filters: TransmittalFilters): TransmittalSummary[];
export function daysInReview(item: TransmittalSummary, now: number): number | null;
export function transmittalCounts(items: TransmittalSummary[]): Record<TransmittalStage | "overdue", number>;
export function transmittalRegisterHref(projectId: string, filters?: Partial<TransmittalFilters>): string;
export function transmittalRecordHref(projectId: string, transmittalId: string): string;
