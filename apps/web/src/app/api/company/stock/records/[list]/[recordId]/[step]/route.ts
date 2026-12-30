import { CONTROL_STEPS, stockNotFound } from "@/server/company-stock-fields";
import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ list: string; recordId: string; step: string }> };

/** Specs 372 and 380: one step on a return, a move, a count, waste, a use-by date or a request between stores. */
export async function POST(request: Request, { params }: Context) {
  const { list, recordId, step } = await params;
  const steps = Object.hasOwn(CONTROL_STEPS, list) ? CONTROL_STEPS[list] : {};
  if (!isUuid(recordId) || !Object.hasOwn(steps, step)) return stockNotFound();
  return sessionCommand(request, `/api/v1/company/stock/${list}/${recordId}/commands:${step}`, steps[step]);
}
