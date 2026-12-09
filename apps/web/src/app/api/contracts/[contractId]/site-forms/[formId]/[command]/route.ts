import { NextResponse } from "next/server";

import { type FieldSpec, isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ contractId: string; formId: string; command: string }> };
const isObject = (value: unknown) => value !== null && typeof value === "object" && !Array.isArray(value);
const version = { check: (value: unknown) => Number.isInteger(value) && (value as number) >= 1 };

const SPECS: Record<string, FieldSpec> = {
  submit: { recordVersion: version },
  reply: { recordVersion: version, reply: { check: isObject } },
  close: { recordVersion: version, close: { check: isObject } },
};

/** Submit a draft, answer a submitted form, or close an answered one. */
export async function POST(request: Request, { params }: Context) {
  const { contractId, formId, command } = await params;
  const spec = Object.hasOwn(SPECS, command) ? SPECS[command] : undefined;
  if (!isUuid(contractId) || !isUuid(formId) || !spec) {
    return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  }
  return sessionCommand(request, `/api/v1/contracts/${contractId}/site/forms/${formId}/commands:${command}`, spec);
}
