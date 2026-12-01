import type { NextResponse } from "next/server";

import { isEmail, isListOf, isOneOf, isText, sessionCommand, sessionRead } from "@/server/onboarding/route-helpers";

export async function GET(request: Request) {
  return sessionRead(request, "/api/v1/platform/companies");
}

export async function POST(request: Request): Promise<NextResponse> {
  return sessionCommand(request, "/api/v1/platform/companies", {
    label: { check: isText(255) },
    company_types: { check: isListOf(isOneOf(["Owner", "Consultant", "Contractor"]), 1, 3) },
    first_administrator_email: { check: isEmail },
    first_administrator_label: { check: isText(255) },
  });
}
