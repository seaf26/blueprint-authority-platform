import { NextResponse } from "next/server";

import { isUuid, sessionMultipartCommand } from "@/server/onboarding/route-helpers";

const MAX_TERMS_BYTES = 25 * 1024 * 1024;
const integerBetween = (min: number, max: number) => (value: string) => /^\d{1,5}$/.test(value) && Number(value) >= min && Number(value) <= max;

export async function POST(request: Request, { params }: { params: Promise<{ tenderId: string }> }): Promise<NextResponse> {
  const { tenderId } = await params;
  if (!isUuid(tenderId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionMultipartCommand(request, `/api/v1/tenders/${tenderId}/contract-draft`, "terms_file", MAX_TERMS_BYTES, {
    retention_basis_points: integerBetween(0, 2000),
    payment_period_days: integerBetween(0, 365),
    completion_date: (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)),
  });
}
