import { LEAVE_PATH } from "@/server/company-leave";
import { isObject, sessionCommand } from "@/server/onboarding/route-helpers";

/** Spec 377: ask for leave, or HR for somebody without a sign-in. The server checks every field. */
export async function POST(request: Request) {
  return sessionCommand(request, `${LEAVE_PATH}/requests`, { request: { check: isObject } });
}
