import { isOneOf, sessionCommand } from "@/server/onboarding/route-helpers";

/** "I am in" and "I am leaving" (spec 371). No time is accepted: the server's clock decides. */
export async function POST(request: Request) {
  return sessionCommand(request, "/api/v1/company/attendance/commands:press", {
    action: { check: isOneOf(["in", "out"]) },
  });
}
