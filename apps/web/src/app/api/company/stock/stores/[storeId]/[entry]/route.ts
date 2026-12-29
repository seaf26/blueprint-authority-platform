import { STOCK_FIELDS, STORE_ENTRIES, stockNotFound } from "@/server/company-stock-fields";
import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ storeId: string; entry: string }> };

/** Specs 366 and 372: everything written in one store, from a delivery to a count or waste. */
export async function POST(request: Request, { params }: Context) {
  const { storeId, entry: asked } = await params;
  const entry = STORE_ENTRIES.find((one) => one === asked);
  if (!isUuid(storeId) || !entry) return stockNotFound();
  return sessionCommand(request, `/api/v1/company/stock/stores/${storeId}/${entry}`, STOCK_FIELDS[entry]);
}

/** Spec 366: the planned quantity of a material for one BOQ item. */
export async function PUT(request: Request, { params }: Context) {
  const { storeId, entry } = await params;
  if (!isUuid(storeId) || entry !== "plans") return stockNotFound();
  return sessionCommand(request, `/api/v1/company/stock/stores/${storeId}/plans`, STOCK_FIELDS.plans, "PUT");
}
