import { NextResponse } from "next/server";

import { isOneOf, isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ contractId: string; taskId: string }> };

/** Mark a staff task done, reopen, cancel or move its due date. The API decides who may. */
export async function PUT(request: Request, { params }: Context) {
  const { contractId, taskId } = await params;
  if (!isUuid(contractId) || !isUuid(taskId))
    return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(
    request,
    `/api/v1/contracts/${contractId}/site/staff-tasks/${taskId}`,
    {
      action: { check: isOneOf(["done", "reopen", "cancel", "due"]) },
      recordVersion: { check: (value: unknown) => Number.isInteger(value) && (value as number) >= 1 },
      note: {
        check: (value: unknown) => value === null || (typeof value === "string" && value.length <= 2000),
        optional: true,
      },
      dueDate: {
        check: (value: unknown) => value === null || (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)),
        optional: true,
      },
    },
    "PUT",
  );
}
