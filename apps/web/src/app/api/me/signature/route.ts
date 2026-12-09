import { sessionCommand, sessionRead } from "@/server/onboarding/route-helpers";

const PNG_DATA_URL = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/;

/** The caller's own signature image for printed forms (owner request 2026-12-09). */
export async function GET(request: Request) {
  return sessionRead(request, "/api/v1/me/signature");
}

/** Save a transparent PNG signature. The API checks the image again (type, transparency, size). */
export async function PUT(request: Request) {
  return sessionCommand(
    request,
    "/api/v1/me/signature",
    {
      image: { check: (value) => typeof value === "string" && value.length <= 360_000 && PNG_DATA_URL.test(value) },
      record_version: { check: (value) => Number.isInteger(value) && (value as number) >= 0 },
    },
    "PUT",
  );
}
