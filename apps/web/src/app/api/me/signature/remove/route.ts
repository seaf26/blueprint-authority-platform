import { sessionCommand } from "@/server/onboarding/route-helpers";

/** Remove the caller's own signature image. */
export async function POST(request: Request) {
  return sessionCommand(request, "/api/v1/me/signature/commands:remove", {
    record_version: { check: (value) => Number.isInteger(value) && (value as number) >= 0 },
  });
}
