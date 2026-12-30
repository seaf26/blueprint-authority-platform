import { attendanceNotFound, isDay } from "@/server/company-attendance";
import { isBoolean, isMaybeUuid, isNote, isReason, isWholeDays, leaveRequestPath } from "@/server/company-leave";
import { type FieldSpec, isVersion, sessionCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ requestId: string; action: string }> };

const version = { recordVersion: { check: isVersion } };
const reason = { reason: { check: isReason }, ...version };
const ACTIONS: Record<string, FieldSpec> = {
  agree: { coverPersonId: { check: isMaybeUuid }, uncoveredSeen: { check: isBoolean }, ...version },
  refuse: reason,
  confirm: { days: { check: isWholeDays }, note: { check: isNote }, ...version },
  withdraw: version,
  cancel: reason,
  "end-early": { lastDay: { check: isDay }, days: { check: isWholeDays }, ...reason },
  "remove-paper": version,
};

/** Spec 377: one step on a request. The server decides who may take it. */
export async function POST(request: Request, { params }: Context) {
  const { requestId, action } = await params;
  const path = leaveRequestPath(requestId);
  if (!path || !Object.hasOwn(ACTIONS, action)) return attendanceNotFound();
  return sessionCommand(request, `${path}/commands:${action}`, ACTIONS[action]);
}
