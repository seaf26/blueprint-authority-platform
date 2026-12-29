import { isObject, sessionCommand, sessionRead } from "@/server/onboarding/route-helpers";

/** Bookings of the contractor's machines (spec 375): read them, or ask for one. The API decides who may. */
export async function GET(request: Request) {
  return sessionRead(request, "/api/v1/company/equipment-bookings");
}

export async function POST(request: Request) {
  return sessionCommand(request, "/api/v1/company/equipment-bookings", {
    booking: { check: isObject },
    recordVersion: { check: (value: unknown) => value === 0 },
  });
}
