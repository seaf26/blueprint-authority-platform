import { sessionRead } from "@/server/onboarding/route-helpers";

/** Active contractor companies the owner can invite to an invite-only tender (spec 360). */
export async function GET(request: Request) {
  return sessionRead(request, "/api/v1/contractor-companies");
}
