import { sessionCommand, sessionRead } from "@/server/onboarding/route-helpers";

const SIZES = ["s", "m", "l"];
const TYPES = ["Owner", "Consultant", "Contractor"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** job id → list of account ids. The API checks the jobs and the people again. */
const isAssignments = (value: unknown) =>
  value !== null &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  Object.entries(value as Record<string, unknown>).every(
    ([job, ids]) =>
      /^[a-z]{1,12}$/.test(job) &&
      Array.isArray(ids) &&
      ids.length <= 20 &&
      ids.every((id) => typeof id === "string" && UUID.test(id)),
  );

/** Spec 369: the caller's own company team (size and who does each job). */
export async function GET(request: Request) {
  return sessionRead(request, "/api/v1/company/team");
}

/** Company administrators save one team. */
export async function PUT(request: Request) {
  return sessionCommand(
    request,
    "/api/v1/company/team",
    {
      company_type: { check: (value) => typeof value === "string" && TYPES.includes(value) },
      record_version: { check: (value) => Number.isInteger(value) && (value as number) >= 0 },
      team_size: { check: (value) => typeof value === "string" && SIZES.includes(value) },
      assignments: { check: isAssignments },
    },
    "PUT",
  );
}
