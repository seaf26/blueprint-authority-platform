import { NextResponse } from "next/server";

import { isUuid } from "@/server/onboarding/route-helpers";

export type DayContext = { params: Promise<{ placeId: string; day: string }> };

const DAY = /^20\d{2}-\d{2}-\d{2}$/;

export const isPlaceId = (value: unknown): value is string => value === "office" || isUuid(value);
export const isDay = (value: unknown): value is string => typeof value === "string" && DAY.test(value);

/** Spec 371: the server path of one place on one day, or null when the address holds anything else. */
export function attendanceDayPath(placeId: string, day: string): string | null {
  return isPlaceId(placeId) && isDay(day) ? `/api/v1/company/attendance/places/${placeId}/days/${day}` : null;
}

export const attendanceNotFound = () => NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
