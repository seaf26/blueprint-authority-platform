import { readCookie, SESSION_COOKIE } from "@/server/auth/bff";
import { onboardingSessionDownload } from "@/server/onboarding/onboarding-api";
import { isUuid } from "@/server/onboarding/route-helpers";

/** Opens the paper's photo or PDF for people of the company (spec 367). */
export async function GET(request: Request, { params }: { params: Promise<{ paperId: string }> }) {
  const { paperId } = await params;
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return Response.json({ status: "unauthenticated" }, { status: 401 });
  if (!isUuid(paperId)) return Response.json({ status: "failed" }, { status: 404 });
  return onboardingSessionDownload(handle, `/api/v1/company/equipment-papers/${paperId}/content`);
}
