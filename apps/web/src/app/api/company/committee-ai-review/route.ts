import { sessionCommand } from "@/server/onboarding/route-helpers";

/** A company administrator lets committee members use the AI price review. The API checks who. */
export async function PUT(request: Request) {
  return sessionCommand(
    request,
    "/api/v1/company/committee-ai-review",
    { enabled: { check: (value) => typeof value === "boolean" } },
    "PUT",
  );
}
