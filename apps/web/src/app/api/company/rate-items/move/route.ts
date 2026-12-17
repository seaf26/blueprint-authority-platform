import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

/** Spec 359: file up to 500 library items under one subcategory. */
export async function POST(request: Request) {
  return sessionCommand(request, "/api/v1/company/rate-items/commands:move", {
    itemIds: {
      check: (value: unknown) =>
        Array.isArray(value) &&
        value.length > 0 &&
        value.length <= 500 &&
        value.every((id) => typeof id === "string" && isUuid(id)),
    },
    subcategoryId: { check: (value: unknown) => typeof value === "string" && isUuid(value) },
  });
}
