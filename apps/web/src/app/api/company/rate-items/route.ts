import { sessionCommand, sessionRead } from "@/server/onboarding/route-helpers";

const isObject = (value: unknown) => value !== null && typeof value === "object" && !Array.isArray(value);

/** The company's private rate library (spec 346): read it, or add an item. */
export async function GET(request: Request) {
  return sessionRead(request, "/api/v1/company/rate-items");
}

export async function POST(request: Request) {
  return sessionCommand(request, "/api/v1/company/rate-items", {
    item: { check: isObject },
    recordVersion: { check: (value: unknown) => value === 0 },
  });
}
