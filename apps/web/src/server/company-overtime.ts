import { isUuid } from "@/server/onboarding/route-helpers";

/** Spec 378: server paths for overtime, or null when an address holds anything unexpected. */
export const OVERTIME_PATH = "/api/v1/company/overtime";

export type OvertimeRequestContext = { params: Promise<{ requestId: string }> };
export type OvertimeMonthContext = { params: Promise<{ month: string }> };
export type OvertimePersonContext = { params: Promise<{ month: string; personId: string }> };

export const overtimeRequestPath = (id: string): string | null =>
  isUuid(id) ? `${OVERTIME_PATH}/requests/${id.toLowerCase()}` : null;

export const overtimeMonthPath = (month: string): string | null =>
  /^20\d{2}-(0[1-9]|1[0-2])$/.test(month) ? `${OVERTIME_PATH}/months/${month}` : null;

export const overtimePersonPath = (month: string, personId: string): string | null => {
  const path = overtimeMonthPath(month);
  return path && isUuid(personId) ? `${path}/people/${personId.toLowerCase()}` : null;
};

export const isClock = (value: unknown) => typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
/** Whole minutes, 0 included. */
export const isMinutes = (value: unknown) => Number.isInteger(value) && (value as number) >= 0;
