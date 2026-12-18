import { sessionCommand } from "@/server/onboarding/route-helpers";

const textOrNull = (max: number) => (value: unknown) =>
  value === null || (typeof value === "string" && value.length <= max);

/** Spec 362: an invited company saves its details after its first sign-in. The API checks everything again. */
export async function POST(request: Request) {
  return sessionCommand(request, "/api/v1/me/company-setup/commands:finish", {
    record_version: { check: (value) => Number.isInteger(value) && (value as number) >= 0 },
    name_en: { check: textOrNull(160) },
    name_ar: { check: textOrNull(160) },
    phone: { check: textOrNull(80) },
    address: { check: textOrNull(300) },
  });
}
