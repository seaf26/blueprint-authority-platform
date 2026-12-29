import { NextResponse } from "next/server";

import { readCookie, SESSION_COOKIE } from "@/server/auth/bff";
import { stockNotFound } from "@/server/company-stock-fields";
import { onboardingSessionDownload } from "@/server/onboarding/onboarding-api";
import { isUuid, sessionMultipartCommand } from "@/server/onboarding/route-helpers";

const MAX_BYTES = 10 * 1024 * 1024;

type Context = { params: Promise<{ wasteId: string }> };

/** Spec 372: the photo of the waste, for the company's own people only. */
export async function GET(request: Request, { params }: Context) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { wasteId } = await params;
  if (!isUuid(wasteId)) return stockNotFound();
  return onboardingSessionDownload(handle, `/api/v1/company/stock/waste/${wasteId}/photo`);
}

/** Spec 372: one photo for each record, added by the person who recorded it. */
export async function POST(request: Request, { params }: Context) {
  const { wasteId } = await params;
  if (!isUuid(wasteId)) return stockNotFound();
  return sessionMultipartCommand(request, `/api/v1/company/stock/waste/${wasteId}/photo`, "file", MAX_BYTES, {});
}
