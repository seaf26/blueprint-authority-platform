import { STOCK_FIELDS, stockNotFound } from "@/server/company-stock-fields";
import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ contractId: string }> };

/** Spec 381: links a BOQ item to the rate library; the API copies the figures and keeps them with the contract. */
export async function PUT(request: Request, { params }: Context) {
  const { contractId } = await params;
  if (!isUuid(contractId)) return stockNotFound();
  return sessionCommand(request, `/api/v1/company/stock/planned-use/${contractId}/links`, STOCK_FIELDS.links, "PUT");
}
