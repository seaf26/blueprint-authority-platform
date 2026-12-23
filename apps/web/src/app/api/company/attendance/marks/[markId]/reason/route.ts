import { attendanceNotFound } from "@/server/company-attendance";
import { isText, isUuid, isVersion, sessionCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ markId: string }> };

/** Why someone was absent, from the person or the HR Officer (spec 371). */
export async function POST(request: Request, { params }: Context) {
  const { markId } = await params;
  if (!isUuid(markId)) return attendanceNotFound();
  return sessionCommand(request, `/api/v1/company/attendance/marks/${markId}/commands:give-reason`, {
    reason: { check: isText(500) },
    recordVersion: { check: isVersion },
  });
}
