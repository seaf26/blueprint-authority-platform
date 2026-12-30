import { attendanceNotFound } from "@/server/company-attendance";
import { isBoolean } from "@/server/company-leave";
import { LOANS_PATH } from "@/server/company-loans";
import { isUuid, isVersion, sessionCommand } from "@/server/onboarding/route-helpers";

/** Spec 379: a director confirms or refuses what HR entered. */
export async function POST(request: Request, { params }: { params: Promise<{ versionId: string }> }) {
  const { versionId } = await params;
  if (!isUuid(versionId)) return attendanceNotFound();
  return sessionCommand(request, `${LOANS_PATH}/rules/versions/${versionId}/commands:decide`, {
    confirm: { check: isBoolean },
    recordVersion: { check: isVersion },
  });
}
