import { sessionRead } from "@/server/onboarding/route-helpers";

/** The contractor company's private suppliers and buying rules (spec 364). Directors and Buyers only. */
export async function GET(request: Request) {
  return sessionRead(request, "/api/v1/company/purchasing");
}
