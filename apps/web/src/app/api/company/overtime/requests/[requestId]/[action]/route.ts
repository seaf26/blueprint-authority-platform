import { attendanceNotFound } from "@/server/company-attendance";
import { isBoolean, isNote, isReason } from "@/server/company-leave";
import { isClock, isMinutes, overtimeRequestPath } from "@/server/company-overtime";
import { type FieldSpec, isVersion, sessionCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ requestId: string; action: string }> };

const version = { recordVersion: { check: isVersion } };
const reason = { reason: { check: isReason }, ...version };
const ACTIONS: Record<string, FieldSpec> = {
  agree: { from: { check: isClock }, to: { check: isClock }, limitSeen: { check: isBoolean }, ...version },
  refuse: reason,
  withdraw: version,
  "call-off": reason,
  "answer-extra": {
    accept: { check: isBoolean },
    minutes: { check: isMinutes },
    reason: { check: isNote },
    limitSeen: { check: isBoolean },
    ...version,
  },
  "send-back": reason,
};

/** Spec 378: one step on a request. The server decides who may take it. */
export async function POST(request: Request, { params }: Context) {
  const { requestId, action } = await params;
  const path = overtimeRequestPath(requestId);
  if (!path || !Object.hasOwn(ACTIONS, action)) return attendanceNotFound();
  return sessionCommand(request, `${path}/commands:${action}`, ACTIONS[action]);
}
