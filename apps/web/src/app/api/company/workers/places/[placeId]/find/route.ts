import { attendanceNotFound } from "@/server/company-attendance";
import { type PlaceContext, workersPlacePath } from "@/server/company-workers";
import { isText, sessionCommand } from "@/server/onboarding/route-helpers";

/** Spec 373: the company's workers by name. In the body, so that no person's name is in an address or a log. */
export async function POST(request: Request, { params }: PlaceContext) {
  const path = workersPlacePath((await params).placeId);
  return path
    ? sessionCommand(request, `${path}/commands:find`, { name: { check: isText(160) } })
    : attendanceNotFound();
}
