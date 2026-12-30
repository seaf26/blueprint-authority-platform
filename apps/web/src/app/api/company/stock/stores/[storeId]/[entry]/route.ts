import { STOCK_FIELDS, STORE_ENTRIES, STORE_SETTINGS, stockNotFound } from "@/server/company-stock-fields";
import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ storeId: string; entry: string }> };

/** Specs 366, 372 and 380: everything written in one store, from a delivery to a request to another store. */
export async function POST(request: Request, { params }: Context) {
  const { storeId, entry: asked } = await params;
  const entry = STORE_ENTRIES.find((one) => one === asked);
  if (!isUuid(storeId) || !entry) return stockNotFound();
  return sessionCommand(request, `/api/v1/company/stock/stores/${storeId}/${entry}`, STOCK_FIELDS[entry]);
}

/** The planned quantity of a material for one BOQ item (spec 366), or its lowest level in the store (spec 380). */
export async function PUT(request: Request, { params }: Context) {
  const { storeId, entry: asked } = await params;
  const entry = STORE_SETTINGS.find((one) => one === asked);
  if (!isUuid(storeId) || !entry) return stockNotFound();
  return sessionCommand(request, `/api/v1/company/stock/stores/${storeId}/${entry}`, STOCK_FIELDS[entry], "PUT");
}
