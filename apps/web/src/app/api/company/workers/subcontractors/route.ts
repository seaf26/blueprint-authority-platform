import { WORKERS_PATH } from "@/server/company-workers";
import { isText, sessionCommand } from "@/server/onboarding/route-helpers";

/** Spec 373: a subcontractor whose workers are counted, by name only. */
export async function POST(request: Request) {
  return sessionCommand(request, `${WORKERS_PATH}/subcontractors`, { name: { check: isText(160) } });
}
