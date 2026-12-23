import { STOCK_FIELDS, stockNotFound } from "@/server/company-stock-fields";
import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

/** Spec 366: rename a material or stop using it (version-checked). */
export async function PUT(request: Request, { params }: { params: Promise<{ materialId: string }> }) {
  const { materialId } = await params;
  if (!isUuid(materialId)) return stockNotFound();
  return sessionCommand(request, `/api/v1/company/stock/materials/${materialId}`, STOCK_FIELDS.changeMaterial, "PUT");
}
