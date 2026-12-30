import { OVERTIME_PATH } from "@/server/company-overtime";
import { isObject, sessionCommand } from "@/server/onboarding/route-helpers";

/** Spec 378: HR enters the company's own overtime rules. They count once a director confirmed them. */
export async function POST(request: Request) {
  return sessionCommand(request, `${OVERTIME_PATH}/rules`, { rules: { check: isObject } });
}
