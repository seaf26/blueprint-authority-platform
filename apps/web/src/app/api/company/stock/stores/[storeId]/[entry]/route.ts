import { STOCK_FIELDS, stockNotFound } from "@/server/company-stock-fields";
import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ storeId: string; entry: string }> };

/** Spec 366: a count, a delivery, or a request or hand-over, written in one store. */
export async function POST(request: Request, { params }: Context) {
  const { storeId, entry } = await params;
  if (!isUuid(storeId) || (entry !== "counts" && entry !== "receipts" && entry !== "issues")) return stockNotFound();
  return sessionCommand(request, `/api/v1/company/stock/stores/${storeId}/${entry}`, STOCK_FIELDS[entry]);
}

/** Spec 366: the planned quantity of a material for one BOQ item. */
export async function PUT(request: Request, { params }: Context) {
  const { storeId, entry } = await params;
  if (!isUuid(storeId) || entry !== "plans") return stockNotFound();
  return sessionCommand(request, `/api/v1/company/stock/stores/${storeId}/plans`, STOCK_FIELDS.plans, "PUT");
}
