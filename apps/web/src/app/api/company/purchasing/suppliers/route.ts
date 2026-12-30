import { sessionCommand } from "@/server/onboarding/route-helpers";
import { supplierFields } from "@/server/purchasing-fields";

/** Add a supplier to the company's private list (spec 364). */
export async function POST(request: Request) {
  return sessionCommand(request, "/api/v1/company/purchasing/suppliers", supplierFields);
}
