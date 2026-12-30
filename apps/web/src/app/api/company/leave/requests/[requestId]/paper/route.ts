import { readCookie, SESSION_COOKIE } from "@/server/auth/bff";
import { attendanceNotFound } from "@/server/company-attendance";
import { type LeaveRequestContext, leaveRequestPath } from "@/server/company-leave";
import { onboardingSessionDownload } from "@/server/onboarding/onboarding-api";
import { sessionMultipartCommand } from "@/server/onboarding/route-helpers";

/** Opens the paper for the HR Officer or the person; never cached, and the opening is recorded (spec 377). */
export async function GET(request: Request, { params }: LeaveRequestContext) {
  const path = leaveRequestPath((await params).requestId);
  if (!path) return attendanceNotFound();
  // Another site may not open it in the person's name: that would write a false line in the record of openings.
  if (request.headers.get("sec-fetch-site") === "cross-site")
    return Response.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return Response.json({ status: "unauthenticated" }, { status: 401 });
  return onboardingSessionDownload(handle, `${path}/paper`);
}

/** Adds the paper of a request, or replaces it: one PDF or picture of 5 MB or less. */
export async function POST(request: Request, { params }: LeaveRequestContext) {
  const path = leaveRequestPath((await params).requestId);
  if (!path) return attendanceNotFound();
  return sessionMultipartCommand(request, `${path}/paper`, "file", 5 * 1024 * 1024, {
    record_version: (value) => /^[1-9]\d{0,8}$/.test(value),
  });
}
