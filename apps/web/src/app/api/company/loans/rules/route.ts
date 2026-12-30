import { LOANS_PATH } from "@/server/company-loans";
import { isObject, sessionCommand } from "@/server/onboarding/route-helpers";

/** Spec 379: HR enters the most that may be taken from a salary. It counts once a director confirmed it. */
export async function POST(request: Request) {
  return sessionCommand(request, `${LOANS_PATH}/rules`, { rules: { check: isObject } });
}
