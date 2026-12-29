import { attendanceNotFound } from "@/server/company-attendance";
import { type WorkersDayContext, workersDayPath } from "@/server/company-workers";
import { isVersion, sessionCommand } from "@/server/onboarding/route-helpers";

/** Spec 373: the Site Manager, or HR in their place, approves the version that was on screen. */
export async function POST(request: Request, { params }: WorkersDayContext) {
  const { placeId, day } = await params;
  const path = workersDayPath(placeId, day);
  if (!path) return attendanceNotFound();
  return sessionCommand(request, `${path}/commands:approve`, {
    recordVersion: { check: isVersion },
    twoSitesSeen: { check: (value) => typeof value === "boolean" },
  });
}
