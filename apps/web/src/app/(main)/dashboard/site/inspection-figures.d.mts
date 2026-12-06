export type InspectionGrade = "A" | "B" | "C" | "D";
export type QualityInspection = {
  ref: { recordType: string; recordId: string; businessVersion: number };
  contractId: string;
  contractorCompanyId: string;
  state: string;
  grade: InspectionGrade | null;
  submittedAt: string;
  deadlineAt: string | null;
  respondedAt: string | null;
  slaOutcome: "on-time" | "pending" | "overdue" | "unconfigured";
};
export type QualityReport = {
  inspections: QualityInspection[];
  openNcrs: Array<{ contractId: string; source: "manual" | "grade-d" }>;
};

export const GRADES: readonly InspectionGrade[];

export function overviewPeriod(today: string): { from: string; to: string };

export function contractInspectionFigures(
  report: QualityReport,
  contractId: string,
): {
  inspections: QualityInspection[];
  total: number;
  open: number;
  grades: Record<InspectionGrade, number>;
  graded: number;
  passed: number;
  passRate: number | null;
  sla: { onTime: number; pending: number; overdue: number; unconfigured: number };
  openNcrs: number;
  openGradeDNcrs: number;
};
