import { sessionRead } from "@/server/onboarding/route-helpers";

export async function GET(request: Request) {
  return sessionRead(request, "/api/v1/company/role-assignment-options");
}
