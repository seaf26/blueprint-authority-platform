import { attendanceNotFound } from "@/server/company-attendance";
import { isMaybeUuid, type LeavePersonContext, leavePersonPath } from "@/server/company-leave";
import { sessionCommand } from "@/server/onboarding/route-helpers";

/** Spec 377: HR chooses who answers this person's requests; null goes back to the Site Manager or a director. */
export async function PUT(request: Request, { params }: LeavePersonContext) {
  const path = leavePersonPath((await params).personId);
  if (!path) return attendanceNotFound();
  return sessionCommand(request, `${path}/manager`, { managerId: { check: isMaybeUuid } }, "PUT");
}
