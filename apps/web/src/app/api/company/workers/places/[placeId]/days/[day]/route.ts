import { attendanceNotFound } from "@/server/company-attendance";
import { type WorkersDayContext, workersDayPath } from "@/server/company-workers";
import { sessionRead } from "@/server/onboarding/route-helpers";

/** Spec 373: the sheet of one site on one day. */
export async function GET(request: Request, { params }: WorkersDayContext) {
  const { placeId, day } = await params;
  const path = workersDayPath(placeId, day);
  return path ? sessionRead(request, path) : attendanceNotFound();
}
