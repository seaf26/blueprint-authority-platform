import { readCookie, SESSION_COOKIE } from "@/server/auth/bff";
import { onboardingSessionDownload } from "@/server/onboarding/onboarding-api";
import { isUuid } from "@/server/onboarding/route-helpers";

/** A photo or voice note of a breakdown or a service, for people of the company (spec 376). */
export async function GET(request: Request, { params }: { params: Promise<{ fileId: string }> }) {
  const { fileId } = await params;
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return Response.json({ status: "unauthenticated" }, { status: 401 });
  if (!isUuid(fileId)) return Response.json({ status: "failed" }, { status: 404 });
  return onboardingSessionDownload(handle, `/api/v1/company/equipment-files/${fileId}/content`);
}
