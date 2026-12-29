import { attendanceNotFound } from "@/server/company-attendance";
import { type WorkersDayContext, workersDayPath } from "@/server/company-workers";
import { isText, isVersion, sessionCommand } from "@/server/onboarding/route-helpers";

/** Spec 373: back to the Site Engineer, with a note. */
export async function POST(request: Request, { params }: WorkersDayContext) {
  const { placeId, day } = await params;
  const path = workersDayPath(placeId, day);
  if (!path) return attendanceNotFound();
  return sessionCommand(request, `${path}/commands:send-back`, {
    recordVersion: { check: isVersion },
    note: { check: isText(500) },
  });
}
