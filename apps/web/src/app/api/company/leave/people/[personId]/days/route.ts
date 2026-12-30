import { attendanceNotFound } from "@/server/company-attendance";
import { type LeavePersonContext, leavePersonPath } from "@/server/company-leave";
import { isObject, sessionCommand } from "@/server/onboarding/route-helpers";

/** Spec 377: HR sets a person's days for a year, or adds and takes off days, with a reason. */
export async function POST(request: Request, { params }: LeavePersonContext) {
  const path = leavePersonPath((await params).personId);
  if (!path) return attendanceNotFound();
  return sessionCommand(request, `${path}/days`, { change: { check: isObject } });
}
