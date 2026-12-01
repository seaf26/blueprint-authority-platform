import { NextResponse } from "next/server";

import { type FieldSpec, isEmail, publicCommand } from "@/server/onboarding/route-helpers";

const password = { check: (value: unknown) => typeof value === "string" && value.length >= 12 && value.length <= 256 };
const token = (max: number) => ({ check: (value: unknown) => typeof value === "string" && value.length >= 1 && value.length <= max });

const STEPS: Record<string, { path: string; spec: FieldSpec }> = {
  accept: { path: "/api/v1/invitations/accept", spec: { token: { check: (value) => typeof value === "string" && value.length >= 32 && value.length <= 128 }, password } },
  "forgot-password": { path: "/api/v1/auth/forgot-password", spec: { email: { check: isEmail } } },
  "reset-password": { path: "/api/v1/auth/reset-password", spec: { email: { check: isEmail }, token: token(256), password } },
};

export async function POST(request: Request, { params }: { params: Promise<{ step: string }> }): Promise<NextResponse> {
  const { step } = await params;
  const definition = Object.hasOwn(STEPS, step) ? STEPS[step] : undefined;
  if (!definition) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return publicCommand(request, definition.path, definition.spec);
}
