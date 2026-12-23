import { isListOf, isObject, sessionCommand } from "@/server/onboarding/route-helpers";

/** Days read in the browser from the machine's file (spec 371); the file itself is never sent. */
export async function POST(request: Request) {
  return sessionCommand(request, "/api/v1/company/attendance/commands:import", {
    codes: { check: isListOf(isObject, 0, 500) },
    rows: { check: isListOf(isObject, 0, 1000) },
  });
}
