import { NextResponse } from "next/server";

import { MAX_PAPER_BYTES, PAPER_TYPES } from "@/lib/company/equipment";
import { isUuid, sessionMultipartCommand } from "@/server/onboarding/route-helpers";

const short = (value: string) => value.length <= 120;

/** Add a paper with its photo or PDF, or the renewed copy of one (spec 367). */
export async function POST(request: Request, { params }: { params: Promise<{ machineId: string }> }) {
  const { machineId } = await params;
  if (!isUuid(machineId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionMultipartCommand(request, `/api/v1/company/equipment/${machineId}/papers`, "file", MAX_PAPER_BYTES, {
    paper_type: (value) => (PAPER_TYPES as readonly string[]).includes(value),
    title: short,
    holder_name: short,
    valid_until: (value) => /^\d{4}-\d{2}-\d{2}$/.test(value),
    must_have: (value) => value === "0" || value === "1",
    replaces_paper_id: (value) => value === "" || isUuid(value),
  });
}
