import { attendanceNotFound } from "@/server/company-attendance";
import { isReason } from "@/server/company-leave";
import { isMinutes, overtimePersonPath } from "@/server/company-overtime";
import { type FieldSpec, isVersion, sessionCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ month: string; personId: string; action: string }> };

const ACTIONS: Record<string, FieldSpec> = {
  // Version 0: this month of this person was never checked.
  check: { total: { check: isMinutes }, recordVersion: { check: isMinutes } },
  reopen: { reason: { check: isReason }, recordVersion: { check: isVersion } },
};

/** Spec 378: HR checks a person's monthly total, or opens it again with a reason. */
export async function POST(request: Request, { params }: Context) {
  const { month, personId, action } = await params;
  const path = overtimePersonPath(month, personId);
  if (!path || !Object.hasOwn(ACTIONS, action)) return attendanceNotFound();
  return sessionCommand(request, `${path}/commands:${action}`, ACTIONS[action]);
}
