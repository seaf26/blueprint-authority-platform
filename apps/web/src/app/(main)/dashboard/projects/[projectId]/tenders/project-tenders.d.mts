export type ProjectTender = {
  tenderId: string;
  packageNumber: string;
  state: "draft" | "published" | "closed";
  issuedAt: string | null;
  bidDeadline: string | null;
  openingAt: string | null;
  openedAt: string | null;
  awardState: string | null;
  counts: { registered: number; qualified: number; bidSubmitted: number } | null;
  links: { status: boolean; openingSession: boolean; addenda: boolean };
};
export type TenderStep =
  | "draft"
  | "bidding"
  | "waitingOpening"
  | "closed"
  | "evaluating"
  | "awardSent"
  | "awardAccepted"
  | "awardDeclined";

export function parseProjectTenders(
  data: unknown,
  projectId: string,
): { canCreate: boolean; items: ProjectTender[] } | null;
export function tenderStep(item: ProjectTender, now: number): TenderStep;
