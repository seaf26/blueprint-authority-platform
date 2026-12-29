import { attendanceNotFound } from "@/server/company-attendance";
import { type WorkersDayContext, workersDayPath } from "@/server/company-workers";
import { sessionRead } from "@/server/onboarding/route-helpers";

/** Spec 373: numbers by trade for the daily report. No name, no company and no amount. */
export async function GET(request: Request, { params }: WorkersDayContext) {
  const { placeId, day } = await params;
  const path = workersDayPath(placeId, day);
  return path ? sessionRead(request, `${path}/headcount`) : attendanceNotFound();
}
