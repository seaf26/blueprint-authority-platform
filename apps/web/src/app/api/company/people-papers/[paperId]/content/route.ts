import { readCookie, SESSION_COOKIE } from "@/server/auth/bff";
import { onboardingSessionDownload } from "@/server/onboarding/onboarding-api";
import { isUuid } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ paperId: string }> };

/** Opens a paper's file for the HR Officer or the person; never cached, and the opening is recorded (spec 368). */
export async function GET(request: Request, { params }: Context) {
  const { paperId } = await params;
  if (!isUuid(paperId)) return Response.json({ status: "failed" }, { status: 404 });
  // Another site may not open it in the person's name: that would write a false line in the record of openings.
  if (request.headers.get("sec-fetch-site") === "cross-site")
    return Response.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return Response.json({ status: "unauthenticated" }, { status: 401 });
  return onboardingSessionDownload(handle, `/api/v1/company/people-papers/${paperId}/content`);
}
