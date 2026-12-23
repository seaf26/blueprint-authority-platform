import { attendanceDayPath, attendanceNotFound, type DayContext } from "@/server/company-attendance";
import { isListOf, isObject, sessionCommand } from "@/server/onboarding/route-helpers";

/** The roll call (spec 371). Also the address a phone sends to when its signal is back. */
export async function PUT(request: Request, { params }: DayContext) {
  const { placeId, day } = await params;
  const path = attendanceDayPath(placeId, day);
  if (!path) return attendanceNotFound();
  return sessionCommand(request, `${path}/marks`, { marks: { check: isListOf(isObject, 1, 500) } }, "PUT");
}
