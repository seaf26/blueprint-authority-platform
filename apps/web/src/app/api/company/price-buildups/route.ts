import { sessionCommand } from "@/server/onboarding/route-helpers";

const isObject = (value: unknown) => value !== null && typeof value === "object" && !Array.isArray(value);

/** Start a price build-up (spec 346). */
export async function POST(request: Request) {
  return sessionCommand(request, "/api/v1/company/price-buildups", {
    buildup: { check: isObject },
    recordVersion: { check: (value: unknown) => value === 0 },
  });
}
