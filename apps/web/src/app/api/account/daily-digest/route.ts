import { sessionCommand } from "@/server/onboarding/route-helpers";

/** Turns the caller's own daily digest e-mail on or off. The API checks the version again. */
export async function PUT(request: Request) {
  return sessionCommand(
    request,
    "/api/v1/me/daily-digest",
    {
      enabled: { check: (value) => typeof value === "boolean" },
      expected_record_version: { check: (value) => Number.isSafeInteger(value) && (value as number) >= 0 },
    },
    "PUT",
  );
}
