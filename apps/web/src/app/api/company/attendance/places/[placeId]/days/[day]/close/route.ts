import { attendanceDayPath, attendanceNotFound, type DayContext } from "@/server/company-attendance";
import { isVersion, sessionCommand } from "@/server/onboarding/route-helpers";

/** Closes the day once everyone is marked (spec 371). */
export async function POST(request: Request, { params }: DayContext) {
  const { placeId, day } = await params;
  const path = attendanceDayPath(placeId, day);
  if (!path) return attendanceNotFound();
  return sessionCommand(request, `${path}/commands:close`, { recordVersion: { check: isVersion } });
}
