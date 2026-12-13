import { sessionCommand, sessionRead } from "@/server/onboarding/route-helpers";

const LIMITS: Record<string, number> = {
  name_en: 160,
  name_ar: 160,
  address: 300,
  phone: 80,
  email: 160,
  website: 160,
};

/** Paper layout choices (owner request 2026-12-13); null keeps the standard layout. */
const CHOICES: Record<string, readonly string[]> = {
  logo_position: ["left", "center", "right"],
  second_logo: ["none", "owner", "consultant", "contractor"],
};

const isProfileChanges = (value: unknown) =>
  value !== null &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  Object.keys(value).length > 0 &&
  Object.entries(value as Record<string, unknown>).every(([key, text]) =>
    Object.hasOwn(CHOICES, key)
      ? text === null || (typeof text === "string" && CHOICES[key].includes(text))
      : Object.hasOwn(LIMITS, key) && (text === null || (typeof text === "string" && text.length <= LIMITS[key])),
  );

/** The caller's own company letterhead (names, contact lines, logo) for printed site forms. */
export async function GET(request: Request) {
  return sessionRead(request, "/api/v1/company/profile");
}

/** Company administrators change some letterhead lines. The API checks the role and the values again. */
export async function PUT(request: Request) {
  return sessionCommand(
    request,
    "/api/v1/company/profile",
    {
      record_version: { check: (value) => Number.isInteger(value) && (value as number) >= 0 },
      profile: { check: isProfileChanges },
    },
    "PUT",
  );
}
