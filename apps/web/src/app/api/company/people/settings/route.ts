import { isVersion, sessionCommand } from "@/server/onboarding/route-helpers";

/** The company administrator switches HR on or off (spec 368). */
export async function PUT(request: Request) {
  return sessionCommand(
    request,
    "/api/v1/company/people/settings",
    { enabled: { check: (value) => typeof value === "boolean" }, recordVersion: { check: isVersion } },
    "PUT",
  );
}
