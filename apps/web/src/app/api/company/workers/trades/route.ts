import { WORKERS_PATH } from "@/server/company-workers";
import { isText, sessionCommand } from "@/server/onboarding/route-helpers";

const isName = (value: unknown) => value === null || isText(80)(value);

/** Spec 373: one more trade in the company's list. */
export async function POST(request: Request) {
  return sessionCommand(request, `${WORKERS_PATH}/trades`, { nameAr: { check: isName }, nameEn: { check: isName } });
}
