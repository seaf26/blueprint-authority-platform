import { readCookie, SESSION_COOKIE } from "@/server/auth/bff";
import { onboardingSessionDownload } from "@/server/onboarding/onboarding-api";
import { isUuid } from "@/server/onboarding/route-helpers";

/** Opens a guarantee letter or bank proof for the people who see the money (spec 363). */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ contractId: string; fileVersionId: string }> },
) {
  const { contractId, fileVersionId } = await params;
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return Response.json({ status: "unauthenticated" }, { status: 401 });
  if (!isUuid(contractId) || !isUuid(fileVersionId)) return Response.json({ status: "failed" }, { status: 404 });
  return onboardingSessionDownload(
    handle,
    `/api/v1/contracts/${contractId}/contract-payments/files/${fileVersionId}/content`,
  );
}
