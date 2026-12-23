import { NextResponse } from "next/server";

import { readCookie, SESSION_COOKIE } from "@/server/auth/bff";
import { stockNotFound } from "@/server/company-stock-fields";
import { onboardingSessionDownload } from "@/server/onboarding/onboarding-api";
import { isUuid, sessionMultipartCommand } from "@/server/onboarding/route-helpers";

const MAX_BYTES = 10 * 1024 * 1024;

type Context = { params: Promise<{ receiptId: string }> };

/** Spec 366: the photo of the delivery note, for the company's own people only. */
export async function GET(request: Request, { params }: Context) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { receiptId } = await params;
  if (!isUuid(receiptId)) return stockNotFound();
  return onboardingSessionDownload(handle, `/api/v1/company/stock/receipts/${receiptId}/photo`);
}

/** Spec 366: one photo per delivery, added by the person who received it. */
export async function POST(request: Request, { params }: Context) {
  const { receiptId } = await params;
  if (!isUuid(receiptId)) return stockNotFound();
  return sessionMultipartCommand(request, `/api/v1/company/stock/receipts/${receiptId}/photo`, "file", MAX_BYTES, {});
}
