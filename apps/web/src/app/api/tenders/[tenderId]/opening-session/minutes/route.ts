import { NextResponse } from "next/server";

import { isListOf, isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

const isEntry = (value: unknown) => {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const entry = value as Record<string, unknown>;
  const keys = Object.keys(entry);
  return (
    keys.length === 4 &&
    ["bid_id", "total_minor", "currency", "remarks"].every((key) => keys.includes(key)) &&
    isUuid(entry.bid_id) &&
    Number.isSafeInteger(entry.total_minor) &&
    (entry.total_minor as number) >= 0 &&
    typeof entry.currency === "string" &&
    /^[A-Z]{3}$/.test(entry.currency) &&
    (entry.remarks === null || (typeof entry.remarks === "string" && entry.remarks.length <= 500))
  );
};

export async function POST(request: Request, { params }: { params: Promise<{ tenderId: string }> }): Promise<NextResponse> {
  const { tenderId } = await params;
  if (!isUuid(tenderId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(request, `/api/v1/tenders/${tenderId}/opening-session/minutes`, {
    entries: { check: isListOf(isEntry, 1, 200) },
    notes: { check: (value) => value === null || (typeof value === "string" && value.length <= 5000), optional: true },
  });
}
