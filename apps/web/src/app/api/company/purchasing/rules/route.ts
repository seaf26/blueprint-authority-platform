import { sessionCommand } from "@/server/onboarding/route-helpers";
import { rulesFields } from "@/server/purchasing-fields";

/** Buying rules of the company (spec 364). A Director only; the API checks. */
export async function PUT(request: Request) {
  return sessionCommand(request, "/api/v1/company/purchasing/rules", rulesFields, "PUT");
}
