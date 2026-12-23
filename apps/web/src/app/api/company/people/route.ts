import { isObject, isVersion, sessionCommand, sessionRead } from "@/server/onboarding/route-helpers";

/** Spec 368: the company's own people, as this person may see them. */
export async function GET(request: Request) {
  return sessionRead(request, "/api/v1/company/people");
}

/** The HR Officer adds a person. */
export async function POST(request: Request) {
  return sessionCommand(request, "/api/v1/company/people", {
    person: { check: isObject },
    recordVersion: { check: isVersion },
  });
}
