import { isDay } from "@/server/company-attendance";
import { WORKERS_PATH } from "@/server/company-workers";
import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

const isAmount = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value > 0;

/** Spec 373: suggest a day rate for a trade; from the Contractor Director it is approved at once. */
export async function POST(request: Request) {
  return sessionCommand(request, `${WORKERS_PATH}/rates`, {
    tradeId: { check: isUuid },
    amount: { check: isAmount },
    from: { check: isDay },
  });
}
