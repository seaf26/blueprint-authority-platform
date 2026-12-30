import { isMaybeUuid, LEAVE_PATH } from "@/server/company-leave";
import { isObject, sessionCommand } from "@/server/onboarding/route-helpers";

/** Spec 377: HR enters a leave type of the company, or a change to one. It counts once a director confirmed it. */
export async function POST(request: Request) {
  return sessionCommand(request, `${LEAVE_PATH}/types`, {
    typeId: { check: isMaybeUuid },
    type: { check: isObject },
  });
}
