import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

const integerBetween = (min: number, max: number) => (value: unknown) => Number.isSafeInteger(value) && (value as number) >= min && (value as number) <= max;

export async function PUT(request: Request, { params }: { params: Promise<{ contractId: string }> }): Promise<NextResponse> {
  const { contractId } = await params;
  if (!isUuid(contractId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(
    request,
    `/api/v1/contracts/${contractId}/draft/commercial-terms`,
    {
      retention_basis_points: { check: integerBetween(0, 2000) },
      payment_period_days: { check: integerBetween(0, 365) },
      completion_date: { check: (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) },
    },
    "PUT",
  );
}
