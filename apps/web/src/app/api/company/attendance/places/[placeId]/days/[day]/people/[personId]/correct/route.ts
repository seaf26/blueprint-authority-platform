import { attendanceDayPath, attendanceNotFound } from "@/server/company-attendance";
import { isObject, isUuid, isVersion, sessionCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ placeId: string; day: string; personId: string }> };

/** The HR Officer corrects a closed day, with a reason (spec 371). */
export async function POST(request: Request, { params }: Context) {
  const { placeId, day, personId } = await params;
  const path = attendanceDayPath(placeId, day);
  if (!path || !isUuid(personId)) return attendanceNotFound();
  return sessionCommand(request, `${path}/people/${personId}/commands:correct`, {
    correction: { check: isObject },
    recordVersion: { check: isVersion },
  });
}
