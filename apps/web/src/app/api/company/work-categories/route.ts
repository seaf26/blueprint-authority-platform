import { sessionCommand, sessionRead } from "@/server/onboarding/route-helpers";

const isObject = (value: unknown) => value !== null && typeof value === "object" && !Array.isArray(value);

/** Spec 359: the company's Category → Subcategory tree; add a category. */
export async function GET(request: Request) {
  return sessionRead(request, "/api/v1/company/work-categories");
}

export async function POST(request: Request) {
  return sessionCommand(request, "/api/v1/company/work-categories", {
    category: { check: isObject },
    recordVersion: { check: (value: unknown) => value === 0 },
  });
}
