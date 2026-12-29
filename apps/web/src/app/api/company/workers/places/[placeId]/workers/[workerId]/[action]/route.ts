import { attendanceNotFound } from "@/server/company-attendance";
import { workersPlacePath } from "@/server/company-workers";
import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ placeId: string; workerId: string; action: string }> };

/** Spec 373: put a worker on the list of a site, or take them off. Days already ticked stay. */
export async function POST(request: Request, { params }: Context) {
  const { placeId, workerId, action } = await params;
  const path = workersPlacePath(placeId);
  if (!path || !isUuid(workerId) || !["list", "unlist"].includes(action)) return attendanceNotFound();
  return sessionCommand(request, `${path}/workers/${workerId}/commands:${action}`);
}
