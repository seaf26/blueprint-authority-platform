import { sessionRead } from "@/server/onboarding/route-helpers";

/** The HR Officer matches the numbers of the fingerprint machine to people (spec 371). */
export async function GET(request: Request) {
  return sessionRead(request, "/api/v1/company/attendance/codes");
}
