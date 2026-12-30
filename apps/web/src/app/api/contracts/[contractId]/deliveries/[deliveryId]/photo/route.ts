import { NextResponse } from "next/server";

import { readCookie, SESSION_COOKIE } from "@/server/auth/bff";
import { onboardingSessionDownload } from "@/server/onboarding/onboarding-api";
import { isUuid, sessionMultipartCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ contractId: string; deliveryId: string }> };

const MAX_BYTES = 10 * 1024 * 1024;
const notFound = () => NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });

/** The photo of the delivery note (spec 383), for the contractor's own people on this contract. */
export async function GET(request: Request, { params }: Context) {
  const { contractId, deliveryId } = await params;
  if (!isUuid(contractId) || !isUuid(deliveryId)) return notFound();
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  return onboardingSessionDownload(handle, `/api/v1/contracts/${contractId}/deliveries/${deliveryId}/photo`);
}

export async function POST(request: Request, { params }: Context) {
  const { contractId, deliveryId } = await params;
  if (!isUuid(contractId) || !isUuid(deliveryId)) return notFound();
  return sessionMultipartCommand(
    request,
    `/api/v1/contracts/${contractId}/deliveries/${deliveryId}/photo`,
    "file",
    MAX_BYTES,
    { commandId: isUuid },
  );
}
