export type ExportList = "drawings" | "comments" | "transmittals" | "approval-log";

export type ApprovalLogItem = {
  decisionId: string;
  drawingId: string;
  drawingNumber: string;
  drawingTitle: string;
  discipline: "architectural" | "structural" | "mep" | "low-current" | "civil";
  revisionId: string;
  revisionCode: string;
  decision: "approved" | "rejected";
  reason: string | null;
  technicalSignerLabel: string | null;
  decidedByLabel: string | null;
  decidedAt: string;
};

export type ApprovalLog = { projectId: string; disciplines: number; truncated: boolean; items: ApprovalLogItem[] };

export declare const EXPORT_LISTS: readonly ExportList[];
export declare function csvCell(value: string | number | null | undefined): string;
export declare function toCsv(header: string[], rows: (string | number | null)[][]): string;
export declare function csvDateTime(iso: string | null | undefined, timeZone: string): string;
export declare function exportFileName(list: ExportList, projectId: string, at: Date): string;
export declare function parseApprovalLog(value: unknown): ApprovalLog | null;
