export type TenderStepId = "documents" | "addenda" | "sealedBids" | "opening" | "evaluation" | "award";
export type TenderStepState = "complete" | "current" | "upcoming" | "unknown";

export const TENDER_STEPS: readonly TenderStepId[];

export type TenderStepStatusInput = {
  stage: string;
  deadlines: { bid: string };
  pendingItems: readonly unknown[];
  counts: { bidSubmitted: number };
} | null;

export type TenderStepOpeningInput = {
  session: { bid_count: number } | null;
  blockers: readonly string[];
  bids: ReadonlyArray<{ technical_score_percentage: number | null }>;
  minutes: { final: boolean; attendees: ReadonlyArray<{ confirmed: boolean }> } | null;
  letter_of_award: { state: string } | null;
} | null;

export function tenderSteps(
  status: TenderStepStatusInput,
  opening: TenderStepOpeningInput,
  now: number,
): Record<TenderStepId, TenderStepState>;

export function currentTenderStep(steps: Record<TenderStepId, TenderStepState>): TenderStepId | null;

export function minutesConfirmations(opening: TenderStepOpeningInput): { confirmed: number; total: number };

export function scoredBids(opening: TenderStepOpeningInput): { scored: number; total: number };
