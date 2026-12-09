import { sessionRead } from "@/server/onboarding/route-helpers";

/** The paper site forms the system offers, with their fields and labels (owner request 2026-12-08). */
export async function GET(request: Request) {
  return sessionRead(request, "/api/v1/site/form-definitions");
}
