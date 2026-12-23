import { attendanceDayPath, attendanceNotFound, type DayContext } from "@/server/company-attendance";
import { sessionRead } from "@/server/onboarding/route-helpers";

/** Spec 371: the list of one place on one day. */
export async function GET(request: Request, { params }: DayContext) {
  const { placeId, day } = await params;
  const path = attendanceDayPath(placeId, day);
  return path ? sessionRead(request, path) : attendanceNotFound();
}
