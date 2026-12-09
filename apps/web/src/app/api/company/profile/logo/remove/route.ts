import { sessionCommand } from "@/server/onboarding/route-helpers";

/** Company administrators remove the company logo; printed forms then show the company name instead. */
export async function POST(request: Request) {
  return sessionCommand(request, "/api/v1/company/profile/logo/commands:remove", {
    record_version: { check: (value) => Number.isInteger(value) && (value as number) >= 0 },
  });
}
