import { NextResponse } from "next/server";

import {
  amendTenderEvaluationCriteria,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COMMAND = /^[A-Za-z0-9._:-]{3,128}$/;
type Context = { params: Promise<{ tenderId: string }> };

export async function POST(request: Request, { params }: Context) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { tenderId } = await params;
  if (!UUID.test(tenderId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return NextResponse.json({ status: "invalid" }, { status: 415 });
  let input: Record<string, unknown>;
  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ status: "invalid" }, { status: 422 });
    input = body as Record<string, unknown>;
  } catch { return NextResponse.json({ status: "invalid" }, { status: 422 }); }
  const commandId = request.headers.get("Idempotency-Key");
  const allowed = ["commandId", "expectedConfigurationVersion", "packageVersion", "addendumNumber", "addendumVersion", "criteria"];
  if (Object.keys(input).some((key) => !allowed.includes(key)) || input.commandId !== commandId || !commandId || !COMMAND.test(commandId) ||
    !Number.isSafeInteger(input.expectedConfigurationVersion) || (input.expectedConfigurationVersion as number) < 1 ||
    !Number.isSafeInteger(input.packageVersion) || (input.packageVersion as number) < 1 ||
    !Number.isSafeInteger(input.addendumNumber) || (input.addendumNumber as number) < 1 ||
    !Number.isSafeInteger(input.addendumVersion) || (input.addendumVersion as number) < 1 || !Array.isArray(input.criteria))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await amendTenderEvaluationCriteria(handle, {
    tenderId, commandId, expectedConfigurationVersion: input.expectedConfigurationVersion as number,
    packageVersion: input.packageVersion as number, addendumNumber: input.addendumNumber as number,
    addendumVersion: input.addendumVersion as number, criteria: input.criteria as never[],
  });
  const status = ({ submitted: 201, unauthenticated: 401, denied: 403, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 } as Record<string, number>)[result.status] ?? 502;
  return NextResponse.json(result, { status });
}
