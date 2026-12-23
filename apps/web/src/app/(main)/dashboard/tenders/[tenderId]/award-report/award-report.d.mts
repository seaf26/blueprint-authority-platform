export type AwardBid = {
  bidId: string;
  company: string;
  receivedAt: string;
  score: number | null;
  meetsPassMark: boolean | null;
  price: { minor: number; currency: string } | null;
  remarks: string | null;
};
export type RankedBid = AwardBid & { rank: number | null; differencePercent: number | null };
export type AwardMinutes = {
  version: number;
  recordedAt: string | null;
  notes: string | null;
  final: boolean;
  attendees: Array<{ label: string; confirmed: boolean; confirmedAt: string | null }>;
};
export type AwardLetter = {
  company: string;
  amountMinor: number;
  currency: string;
  state: "issued" | "accepted" | "declined";
  awardedAt: string | null;
  reason: string | null;
  /** Why the CEO did not award the committee's recommended bid; null when he followed it or there was none. */
  differsReason?: string | null;
  respondedAt: string | null;
  responseReason: string | null;
};
export type AwardReport = {
  tenderId: string;
  packageNumber: string | null;
  projectId: string;
  openedAt: string | null;
  passMark: number | null;
  bids: AwardBid[];
  minutes: AwardMinutes | null;
  letter: AwardLetter | null;
};
export type AwardSummary = {
  received: number;
  scored: number;
  meetingPassMark: number | null;
  priced: number;
  confirmed: number;
  attendees: number;
};

export function parseAwardReport(data: unknown, tenderId: string): AwardReport | null;
export function rankBids(bids: AwardBid[]): RankedBid[];
export function awardSummary(report: AwardReport): AwardSummary;
export function formatMinor(minor: number, currency: string, locale: "en" | "ar"): string;
