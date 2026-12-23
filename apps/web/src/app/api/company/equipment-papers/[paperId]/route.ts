import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

const isObject = (value: unknown) => value !== null && typeof value === "object" && !Array.isArray(value);

/** Correct a paper's details; its file changes only by renewing it (spec 367). */
export async function PUT(request: Request, { params }: { params: Promise<{ paperId: string }> }) {
  const { paperId } = await params;
  if (!isUuid(paperId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(
    request,
    `/api/v1/company/equipment-papers/${paperId}`,
    { paper: { check: isObject }, recordVersion: { check: Number.isSafeInteger } },
    "PUT",
  );
}
