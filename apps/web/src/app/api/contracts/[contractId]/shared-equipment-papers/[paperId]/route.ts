import { readCookie, SESSION_COOKIE } from "@/server/auth/bff";
import { onboardingSessionDownload } from "@/server/onboarding/onboarding-api";
import { isUuid } from "@/server/onboarding/route-helpers";

/** Opens one shared machine paper for the contract's Resident Engineer (spec 367). */
export async function GET(request: Request, { params }: { params: Promise<{ contractId: string; paperId: string }> }) {
  const { contractId, paperId } = await params;
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return Response.json({ status: "unauthenticated" }, { status: 401 });
  if (!isUuid(contractId) || !isUuid(paperId)) return Response.json({ status: "failed" }, { status: 404 });
  return onboardingSessionDownload(
    handle,
    `/api/v1/contracts/${contractId}/shared-equipment-papers/${paperId}/content`,
  );
}
