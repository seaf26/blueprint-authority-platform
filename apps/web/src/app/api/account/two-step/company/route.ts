import { sessionCommand } from "@/server/onboarding/route-helpers";

/** A billing administrator requires (or stops requiring) two-step for the whole company. The API checks who. */
export async function PUT(request: Request) {
  return sessionCommand(
    request,
    "/api/v1/company/two-step",
    { required: { check: (value) => typeof value === "boolean" } },
    "PUT",
  );
}
