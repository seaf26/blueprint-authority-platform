import type { NextResponse } from "next/server";

import { isEmail, isListOf, isOneOf, isText, sessionCommand, sessionRead } from "@/server/onboarding/route-helpers";

export async function GET(request: Request) {
  return sessionRead(request, "/api/v1/company/invitations");
}

export async function POST(request: Request): Promise<NextResponse> {
  return sessionCommand(request, "/api/v1/company/invitations", {
    email: { check: isEmail },
    account_label: { check: isText(255) },
    capabilities: { check: isListOf(isOneOf(["COMPANY_ADMINISTRATOR", "COMPANY_BILLING_ADMINISTRATOR"]), 0, 2), optional: true },
  });
}
