import { OVERTIME_PATH } from "@/server/company-overtime";
import { isObject, sessionCommand } from "@/server/onboarding/route-helpers";

/** Spec 378: ask for overtime, or a manager for their people. The server checks every field. */
export async function POST(request: Request) {
  return sessionCommand(request, `${OVERTIME_PATH}/requests`, { request: { check: isObject } });
}
