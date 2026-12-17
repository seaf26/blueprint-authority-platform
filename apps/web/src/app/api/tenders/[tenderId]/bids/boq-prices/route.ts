import { NextResponse } from "next/server";

import { isUuid, sessionCommand, sessionRead } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ tenderId: string }> };

const notFound = () => NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
const isRates = (value: unknown) =>
  value !== null &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  Object.entries(value as Record<string, unknown>).every(
    ([key, rate]) => isUuid(key) && (rate === null || typeof rate === "string"),
  );

/** The tender's BOQ sheet with this bidder company's private rates (spec 358 part 2). */
export async function GET(request: Request, { params }: Context) {
  const { tenderId } = await params;
  if (!isUuid(tenderId)) return notFound();
  return sessionRead(request, `/api/v1/tenders/${tenderId}/my-bid/boq-prices`);
}

/** Save the draft rates (version-checked). */
export async function PUT(request: Request, { params }: Context) {
  const { tenderId } = await params;
  if (!isUuid(tenderId)) return notFound();
  return sessionCommand(
    request,
    `/api/v1/tenders/${tenderId}/my-bid/boq-prices`,
    {
      rates: { check: isRates },
      recordVersion: { check: (value: unknown) => Number.isInteger(value) && (value as number) >= 0 },
    },
    "PUT",
  );
}
