import { STOCK_FIELDS, stockNotFound } from "@/server/company-stock-fields";
import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

/** Spec 366: rename or close a store (version-checked). */
export async function PUT(request: Request, { params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  if (!isUuid(storeId)) return stockNotFound();
  return sessionCommand(request, `/api/v1/company/stock/stores/${storeId}`, STOCK_FIELDS.changeStore, "PUT");
}
