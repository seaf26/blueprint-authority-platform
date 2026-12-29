import { attendanceNotFound } from "@/server/company-attendance";
import { type PlaceContext, workersPlacePath } from "@/server/company-workers";
import { isObject, sessionCommand } from "@/server/onboarding/route-helpers";

/** Spec 373: a new worker, on the list of this site. */
export async function POST(request: Request, { params }: PlaceContext) {
  const path = workersPlacePath((await params).placeId);
  if (!path) return attendanceNotFound();
  return sessionCommand(request, `${path}/workers`, {
    worker: { check: isObject },
    sameNameSeen: { check: (value) => typeof value === "boolean" },
  });
}
