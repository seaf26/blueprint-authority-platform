import { attendanceNotFound } from "@/server/company-attendance";
import { WORKERS_PATH } from "@/server/company-workers";
import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

/** Spec 373: the HR Officer opens one ID number. A command, not a read: every opening is written down. */
export async function POST(request: Request, { params }: { params: Promise<{ workerId: string }> }) {
  const { workerId } = await params;
  return isUuid(workerId)
    ? sessionCommand(request, `${WORKERS_PATH}/${workerId}/commands:show-number`)
    : attendanceNotFound();
}
