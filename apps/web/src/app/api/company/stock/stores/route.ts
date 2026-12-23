import { STOCK_FIELDS } from "@/server/company-stock-fields";
import { sessionCommand } from "@/server/onboarding/route-helpers";

/** Spec 366: the company administrator opens a store. */
export async function POST(request: Request) {
  return sessionCommand(request, "/api/v1/company/stock/stores", STOCK_FIELDS.openStore);
}
