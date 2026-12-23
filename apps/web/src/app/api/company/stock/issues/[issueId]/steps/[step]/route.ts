import { ISSUE_STEPS, stockNotFound } from "@/server/company-stock-fields";
import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

/** Spec 366: hand over, confirm, cancel or undo. */
export async function POST(request: Request, { params }: { params: Promise<{ issueId: string; step: string }> }) {
  const { issueId, step } = await params;
  if (!isUuid(issueId) || !Object.hasOwn(ISSUE_STEPS, step)) return stockNotFound();
  return sessionCommand(request, `/api/v1/company/stock/issues/${issueId}/commands:${step}`, ISSUE_STEPS[step]);
}
