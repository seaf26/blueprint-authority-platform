import { readCookie, SESSION_COOKIE } from "@/server/auth/bff";
import { onboardingSessionDownload } from "@/server/onboarding/onboarding-api";
import { isUuid } from "@/server/onboarding/route-helpers";

/** The photo taken when a machine arrived at a site or left it, for people of the company (spec 375). */
export async function GET(request: Request, { params }: { params: Promise<{ moveId: string }> }) {
  const { moveId } = await params;
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return Response.json({ status: "unauthenticated" }, { status: 401 });
  if (!isUuid(moveId)) return Response.json({ status: "failed" }, { status: 404 });
  return onboardingSessionDownload(handle, `/api/v1/company/equipment-moves/${moveId}/photo`);
}
