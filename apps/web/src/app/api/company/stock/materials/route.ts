import { STOCK_FIELDS } from "@/server/company-stock-fields";
import { sessionCommand } from "@/server/onboarding/route-helpers";

/** Spec 366: add a material to the company's list. */
export async function POST(request: Request) {
  return sessionCommand(request, "/api/v1/company/stock/materials", STOCK_FIELDS.addMaterial);
}
