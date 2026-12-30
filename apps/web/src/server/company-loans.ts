import { isUuid } from "@/server/onboarding/route-helpers";

/** Spec 379: server paths for loans, or null when an address holds anything unexpected. */
export const LOANS_PATH = "/api/v1/company/loans";

export type LoanContext = { params: Promise<{ loanId: string }> };

export const loanPath = (id: string): string | null =>
  isUuid(id) ? `${LOANS_PATH}/requests/${id.toLowerCase()}` : null;

/** Whole piastres above zero, or a whole number of months. */
export const isCount = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 1;
export const isMaybeCount = (value: unknown) => value === null || isCount(value);
export const isMonth = (value: unknown) => typeof value === "string" && /^20\d{2}-(0[1-9]|1[0-2])$/.test(value);
