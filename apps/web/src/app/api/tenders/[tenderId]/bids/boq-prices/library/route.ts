import { NextResponse } from "next/server";

import { isUuid, sessionCommand, sessionRead } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ tenderId: string }> };

const notFound = () => NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });

/** Items of the bidder company's own rate library that match the BOQ lines (nothing is saved). */
export async function GET(request: Request, { params }: Context) {
  const { tenderId } = await params;
  if (!isUuid(tenderId)) return notFound();
  return sessionRead(request, `/api/v1/tenders/${tenderId}/my-bid/boq-prices/library-matches`);
}

/** AI matching for the lines the wording did not match; only wording and units reach the model. */
export async function POST(request: Request, { params }: Context) {
  const { tenderId } = await params;
  if (!isUuid(tenderId)) return notFound();
  return sessionCommand(request, `/api/v1/tenders/${tenderId}/my-bid/boq-prices/library-matches`, {
    lineIds: {
      check: (value: unknown) => Array.isArray(value) && value.length > 0 && value.length <= 2000 && value.every(isUuid),
    },
    locale: { check: (value: unknown) => value === "en" || value === "ar" },
  });
}
