import { sessionCommand, sessionRead } from "@/server/onboarding/route-helpers";

const isObject = (value: unknown) => value !== null && typeof value === "object" && !Array.isArray(value);

/** The contractor's own machines and papers (spec 367): read the list, or add a machine. The API decides who may. */
export async function GET(request: Request) {
  return sessionRead(request, "/api/v1/company/equipment");
}

export async function POST(request: Request) {
  return sessionCommand(request, "/api/v1/company/equipment", {
    machine: { check: isObject },
    recordVersion: { check: (value: unknown) => value === 0 },
  });
}
