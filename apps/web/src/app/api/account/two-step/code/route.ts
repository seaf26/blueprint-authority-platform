import { sessionCommand } from "@/server/onboarding/route-helpers";

/** Emails the caller a code, needed only to turn their own two-step off. */
export async function POST(request: Request) {
  return sessionCommand(request, "/api/v1/me/two-step/code");
}
