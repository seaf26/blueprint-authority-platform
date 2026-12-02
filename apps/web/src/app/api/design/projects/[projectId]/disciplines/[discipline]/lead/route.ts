import { NextResponse } from "next/server";

import { isOneOf, isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

const DISCIPLINES = ["architectural", "structural", "mep", "low-current", "civil"];

export async function PUT(request: Request, { params }: { params: Promise<{ projectId: string; discipline: string }> }): Promise<NextResponse> {
  const { projectId, discipline } = await params;
  if (!isUuid(projectId) || !isOneOf(DISCIPLINES)(discipline)) return NextResponse.json({ status: "failed", code: "PROJECT_NOT_FOUND" }, { status: 404 });
  return sessionCommand(
    request,
    `/api/v1/projects/${projectId}/design/disciplines/${discipline}/lead`,
    {
      lead_customer_account_id: { check: isUuid },
      command_id: { check: isUuid },
      expected_record_version: { check: (value) => Number.isSafeInteger(value) && (value as number) >= 0 },
    },
    "PUT",
  );
}
