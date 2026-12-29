import { attendanceNotFound } from "@/server/company-attendance";
import { WORKERS_PATH } from "@/server/company-workers";
import { isUuid, isVersion, sessionCommand } from "@/server/onboarding/route-helpers";

/** Spec 373: the Contractor Director approves or refuses a suggested day rate. */
export async function POST(request: Request, { params }: { params: Promise<{ rateId: string }> }) {
  const { rateId } = await params;
  if (!isUuid(rateId)) return attendanceNotFound();
  return sessionCommand(request, `${WORKERS_PATH}/rates/${rateId}/commands:decide`, {
    approve: { check: (value) => typeof value === "boolean" },
    recordVersion: { check: isVersion },
  });
}
