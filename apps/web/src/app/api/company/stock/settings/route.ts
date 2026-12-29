import { STOCK_FIELDS } from "@/server/company-stock-fields";
import { sessionCommand } from "@/server/onboarding/route-helpers";

/** Spec 372: the company administrator sets the loss above which the Contractor Director approves too. */
export async function PUT(request: Request) {
  return sessionCommand(request, "/api/v1/company/stock/settings", STOCK_FIELDS.limit, "PUT");
}
