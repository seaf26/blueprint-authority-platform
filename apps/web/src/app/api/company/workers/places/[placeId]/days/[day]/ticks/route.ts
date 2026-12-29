import { attendanceNotFound } from "@/server/company-attendance";
import { type WorkersDayContext, workersDayPath } from "@/server/company-workers";
import { isListOf, isObject, sessionCommand } from "@/server/onboarding/route-helpers";

/** Who came (spec 373). Also the address a phone sends to when its signal is back. */
export async function PUT(request: Request, { params }: WorkersDayContext) {
  const { placeId, day } = await params;
  const path = workersDayPath(placeId, day);
  if (!path) return attendanceNotFound();
  const fields = { ticks: { check: isListOf(isObject, 0, 1000) }, counts: { check: isListOf(isObject, 0, 300) } };
  return sessionCommand(request, `${path}/ticks`, fields, "PUT");
}
