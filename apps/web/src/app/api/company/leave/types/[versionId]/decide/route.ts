import { attendanceNotFound } from "@/server/company-attendance";
import { isBoolean, LEAVE_PATH } from "@/server/company-leave";
import { isUuid, isVersion, sessionCommand } from "@/server/onboarding/route-helpers";

/** Spec 377: a director confirms or refuses what HR entered. */
export async function POST(request: Request, { params }: { params: Promise<{ versionId: string }> }) {
  const { versionId } = await params;
  if (!isUuid(versionId)) return attendanceNotFound();
  return sessionCommand(request, `${LEAVE_PATH}/types/versions/${versionId}/commands:decide`, {
    confirm: { check: isBoolean },
    recordVersion: { check: isVersion },
  });
}
