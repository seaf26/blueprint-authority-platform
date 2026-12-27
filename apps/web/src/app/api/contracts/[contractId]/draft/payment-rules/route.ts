import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

const basisPoints = (min: number) => (value: unknown) =>
  Number.isSafeInteger(value) && (value as number) >= min && (value as number) <= 10000;
const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const isName = (value: unknown) => typeof value === "string" && value.trim() !== "" && value.length <= 120;

/** The API repeats these checks and adds the ones that need the contract (spec 363). */
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ contractId: string }> },
): Promise<NextResponse> {
  const { contractId } = await params;
  if (!isUuid(contractId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(
    request,
    `/api/v1/contracts/${contractId}/draft/payment-rules`,
    {
      advance_basis_points: { check: basisPoints(0) },
      recovery_basis_points: { check: basisPoints(0) },
      retention_limit_basis_points: { check: (value) => value === null || basisPoints(0)(value) },
      completion_release_basis_points: { check: basisPoints(0) },
      vat: {
        check: (value) =>
          value === null ||
          (isRecord(value) &&
            basisPoints(1)(value.basis_points) &&
            typeof value.after_recovery === "boolean" &&
            typeof value.after_retention === "boolean"),
      },
      deductions: {
        check: (value) =>
          Array.isArray(value) &&
          value.length <= 10 &&
          value.every(
            (line) =>
              isRecord(line) &&
              isName(line.name_en) &&
              isName(line.name_ar) &&
              basisPoints(1)(line.basis_points) &&
              (line.base === "work" || line.base === "net"),
          ),
      },
    },
    "PUT",
  );
}
