import { isUuid } from "@/server/onboarding/route-helpers";

/** Spec 377: server paths for leave, or null when an address holds anything unexpected. */
export const LEAVE_PATH = "/api/v1/company/leave";

export type LeaveRequestContext = { params: Promise<{ requestId: string }> };
export type LeavePersonContext = { params: Promise<{ personId: string }> };

export const leaveRequestPath = (id: string): string | null =>
  isUuid(id) ? `${LEAVE_PATH}/requests/${id.toLowerCase()}` : null;

export const leavePersonPath = (id: string): string | null =>
  isUuid(id) ? `${LEAVE_PATH}/people/${id.toLowerCase()}` : null;

/** "?year=2026" for a year in an address; empty, which means this year, for anything else. */
export const leaveYearQuery = (value: unknown): string =>
  typeof value === "string" && /^20\d{2}$/.test(value) ? `?year=${value}` : "";

const REASON_MAX = 500;
export const isReason = (value: unknown) =>
  typeof value === "string" && value.trim().length > 0 && value.length <= REASON_MAX;
export const isNote = (value: unknown) => value === null || isReason(value);
export const isMaybeUuid = (value: unknown) => value === null || isUuid(value);
export const isBoolean = (value: unknown) => typeof value === "boolean";
export const isWholeDays = (value: unknown) =>
  Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 366;
