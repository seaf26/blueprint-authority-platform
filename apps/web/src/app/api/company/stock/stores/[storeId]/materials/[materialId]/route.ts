import { stockNotFound } from "@/server/company-stock-fields";
import { isUuid, sessionRead } from "@/server/onboarding/route-helpers";

/** Spec 366: the history of one material in one store. */
export async function GET(request: Request, { params }: { params: Promise<{ storeId: string; materialId: string }> }) {
  const { storeId, materialId } = await params;
  if (!isUuid(storeId) || !isUuid(materialId)) return stockNotFound();
  return sessionRead(request, `/api/v1/company/stock/stores/${storeId}/materials/${materialId}/movements`);
}
