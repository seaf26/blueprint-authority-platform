import { attendanceNotFound } from "@/server/company-attendance";
import { type WorkersDayContext, workersDayPath } from "@/server/company-workers";
import { isText, isVersion, sessionCommand } from "@/server/onboarding/route-helpers";

/** Spec 373: the HR Officer opens an approved day again, with a reason. */
export async function POST(request: Request, { params }: WorkersDayContext) {
  const { placeId, day } = await params;
  const path = workersDayPath(placeId, day);
  if (!path) return attendanceNotFound();
  return sessionCommand(request, `${path}/commands:reopen`, {
    recordVersion: { check: isVersion },
    reason: { check: isText(500) },
  });
}
