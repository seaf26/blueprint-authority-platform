import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

/** Spec 349: turns the caller's own two-step on, or off with an emailed code. The API decides. */
export async function PUT(request: Request) {
  return sessionCommand(
    request,
    "/api/v1/me/two-step",
    {
      enabled: { check: (value) => typeof value === "boolean" },
      challengeId: { check: isUuid, optional: true },
      code: { check: (value) => typeof value === "string" && /^\d{6}$/.test(value), optional: true },
    },
    "PUT",
  );
}
