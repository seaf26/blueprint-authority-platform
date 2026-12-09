import { isDisplayPreferenceChanges } from "@/lib/preferences/account-preferences.mjs";
import { sessionCommand } from "@/server/onboarding/route-helpers";

/** Saves some of the caller's own dashboard look to their account. The API checks keys and values again. */
export async function PUT(request: Request) {
  return sessionCommand(
    request,
    "/api/v1/me/display-preferences",
    { preferences: { check: isDisplayPreferenceChanges } },
    "PUT",
  );
}
