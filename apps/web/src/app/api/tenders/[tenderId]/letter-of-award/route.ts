import { NextResponse } from "next/server";

import { isText, isUuid, sessionCommand, sessionRead } from "@/server/onboarding/route-helpers";

const notFound = () => NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });

export async function GET(request: Request, { params }: { params: Promise<{ tenderId: string }> }) {
  const { tenderId } = await params;
  if (!isUuid(tenderId)) return notFound();
  return sessionRead(request, `/api/v1/tenders/${tenderId}/letter-of-award`);
}

export async function POST(request: Request, { params }: { params: Promise<{ tenderId: string }> }) {
  const { tenderId } = await params;
  if (!isUuid(tenderId)) return notFound();
  return sessionCommand(request, `/api/v1/tenders/${tenderId}/letter-of-award`, {
    bid_id: { check: isUuid },
    reason: { check: isText(2000) },
    differs_reason: {
      check: (value) => value === null || (typeof value === "string" && value.length <= 2000),
      optional: true,
    },
  });
}
