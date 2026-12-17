import { sessionCommand } from "@/server/onboarding/route-helpers";

const isObject = (value: unknown) => value !== null && typeof value === "object" && !Array.isArray(value);

/** Spec 359: add a subcategory under one of the company's categories. */
export async function POST(request: Request) {
  return sessionCommand(request, "/api/v1/company/work-subcategories", {
    subcategory: { check: isObject },
    recordVersion: { check: (value: unknown) => value === 0 },
  });
}
