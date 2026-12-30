import { attendanceNotFound, isDay } from "@/server/company-attendance";
import { isReason } from "@/server/company-leave";
import { isCount, isMaybeCount, isMonth, loanPath } from "@/server/company-loans";
import { type FieldSpec, isObject, isUuid, isVersion, sessionCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ loanId: string; action: string }> };

const version = { recordVersion: { check: isVersion } };
const reason = { reason: { check: isReason }, ...version };
const ACTIONS: Record<string, FieldSpec> = {
  check: { months: { check: isCount }, firstMonth: { check: isMonth }, payMinor: { check: isMaybeCount }, ...version },
  approve: version,
  refuse: reason,
  "send-back": reason,
  withdraw: version,
  pay: { paidOn: { check: isDay }, ...version },
  "undo-paid": reason,
  repay: { entry: { check: isObject }, ...version },
  "take-out": { entryId: { check: isUuid }, ...reason },
};

/** Spec 379: one step on a loan. The server decides who may take it. */
export async function POST(request: Request, { params }: Context) {
  const { loanId, action } = await params;
  const path = loanPath(loanId);
  if (!path || !Object.hasOwn(ACTIONS, action)) return attendanceNotFound();
  return sessionCommand(request, `${path}/commands:${action}`, ACTIONS[action]);
}
