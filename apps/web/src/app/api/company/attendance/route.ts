import { sessionRead } from "@/server/onboarding/route-helpers";

/** Spec 371: the caller's own day, and the places the caller marks. */
export async function GET(request: Request) {
  return sessionRead(request, "/api/v1/company/attendance");
}
