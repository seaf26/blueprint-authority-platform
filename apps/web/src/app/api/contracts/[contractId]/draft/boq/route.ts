import { NextResponse } from "next/server";

import { isListOf, isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

const DISCIPLINES = ["architectural", "structural", "mep", "low-current", "civil"];

const isLine = (value: unknown) => {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const line = value as Record<string, unknown>;
  const keys = Object.keys(line);
  return (
    keys.length === 7 &&
    ["item_code", "description", "discipline", "unit", "quantity", "unit_rate_minor", "location"].every((key) => keys.includes(key)) &&
    typeof line.item_code === "string" &&
    /^[A-Za-z0-9._\-/ ]{1,128}$/.test(line.item_code) &&
    typeof line.description === "string" &&
    line.description.length >= 1 &&
    line.description.length <= 500 &&
    typeof line.discipline === "string" &&
    DISCIPLINES.includes(line.discipline) &&
    (line.unit === null || (typeof line.unit === "string" && line.unit.length <= 32)) &&
    typeof line.quantity === "string" &&
    /^\d{1,21}(\.\d{1,9})?$/.test(line.quantity) &&
    /[1-9]/.test(line.quantity) &&
    Number.isSafeInteger(line.unit_rate_minor) &&
    (line.unit_rate_minor as number) >= 0 &&
    (line.location === null || (typeof line.location === "string" && line.location.length <= 255))
  );
};

export async function PUT(request: Request, { params }: { params: Promise<{ contractId: string }> }): Promise<NextResponse> {
  const { contractId } = await params;
  if (!isUuid(contractId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(request, `/api/v1/contracts/${contractId}/draft/boq`, { items: { check: isListOf(isLine, 1, 2000) } }, "PUT");
}
