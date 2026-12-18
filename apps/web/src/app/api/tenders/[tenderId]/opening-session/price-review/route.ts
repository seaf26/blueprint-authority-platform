import { NextResponse } from "next/server";

import { isOneOf, isUuid, sessionCommand, sessionRead } from "@/server/onboarding/route-helpers";

// Spec 361: AI review of the opened bid prices, for the committee chair, procurement manager and CEO. Saved by version.
export async function GET(request: Request, { params }: { params: Promise<{ tenderId: string }> }) {
  const { tenderId } = await params;
  if (!isUuid(tenderId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  const version = new URL(request.url).searchParams.get("version");
  if (version !== null && !/^[1-9]\d{0,5}$/.test(version))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const query = version === null ? "" : `?version=${version}`;
  return sessionRead(request, `/api/v1/tenders/${tenderId}/opening-session/price-review${query}`);
}

export async function POST(request: Request, { params }: { params: Promise<{ tenderId: string }> }) {
  const { tenderId } = await params;
  if (!isUuid(tenderId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(request, `/api/v1/tenders/${tenderId}/opening-session/price-review`, {
    locale: { check: isOneOf(["en", "ar"]) },
  });
}
