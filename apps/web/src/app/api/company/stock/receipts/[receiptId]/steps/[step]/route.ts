import { RECEIPT_STEPS, stockNotFound } from "@/server/company-stock-fields";
import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

/** Spec 366: send a delivery for inspection, act on the answer, or undo it. */
export async function POST(request: Request, { params }: { params: Promise<{ receiptId: string; step: string }> }) {
  const { receiptId, step } = await params;
  if (!isUuid(receiptId) || !Object.hasOwn(RECEIPT_STEPS, step)) return stockNotFound();
  return sessionCommand(request, `/api/v1/company/stock/receipts/${receiptId}/commands:${step}`, RECEIPT_STEPS[step]);
}
