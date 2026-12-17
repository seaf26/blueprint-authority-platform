import { sessionCommand } from "@/server/onboarding/route-helpers";

const FIELDS = new Set([
  "categoryAr",
  "categoryEn",
  "code",
  "csiCode",
  "defaultQuantity",
  "descriptionAr",
  "descriptionEn",
  "key",
  "notes",
  "subcategoryAr",
  "subcategoryEn",
  "unit",
]);

/** Spec 359 part 3: Excel rows read in the browser; save false only checks them. The API checks every row. */
export async function POST(request: Request) {
  return sessionCommand(request, "/api/v1/company/rate-items/commands:import", {
    columns: {
      check: (value: unknown) =>
        Array.isArray(value) &&
        value.length <= FIELDS.size &&
        value.every((field) => typeof field === "string" && FIELDS.has(field)),
    },
    rows: {
      check: (value: unknown) =>
        Array.isArray(value) &&
        value.length > 0 &&
        value.length <= 2000 &&
        value.every((row) => row !== null && typeof row === "object" && !Array.isArray(row)),
    },
    save: { check: (value: unknown) => typeof value === "boolean" },
  });
}
