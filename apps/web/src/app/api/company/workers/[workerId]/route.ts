import { attendanceNotFound } from "@/server/company-attendance";
import { WORKERS_PATH } from "@/server/company-workers";
import { isObject, isUuid, isVersion, sessionCommand, sessionRead } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ workerId: string }> };

/** Spec 373: one worker, for HR and the Site Manager. The ID number is not in the answer, only that there is one. */
export async function GET(request: Request, { params }: Context) {
  const { workerId } = await params;
  return isUuid(workerId) ? sessionRead(request, `${WORKERS_PATH}/${workerId}`) : attendanceNotFound();
}

export async function PUT(request: Request, { params }: Context) {
  const { workerId } = await params;
  if (!isUuid(workerId)) return attendanceNotFound();
  const fields = { worker: { check: isObject }, recordVersion: { check: isVersion } };
  return sessionCommand(request, `${WORKERS_PATH}/${workerId}`, fields, "PUT");
}
