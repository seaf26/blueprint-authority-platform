import { LOANS_PATH } from "@/server/company-loans";
import { isObject, sessionCommand } from "@/server/onboarding/route-helpers";

/** Spec 379: ask for a loan, or HR for somebody without a sign-in. The server checks every field. */
export async function POST(request: Request) {
  return sessionCommand(request, `${LOANS_PATH}/requests`, { request: { check: isObject } });
}
