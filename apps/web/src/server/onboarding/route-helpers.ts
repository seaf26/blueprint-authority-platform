import { NextResponse } from "next/server";

import { clientAddress } from "@/server/auth/client-address";
import { readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE } from "@/server/auth/bff";
import { type OnboardingResult, onboardingPublicRequest, onboardingSessionMultipart, onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const isText = (max: number) => (value: unknown) => typeof value === "string" && value.trim().length > 0 && value.length <= max;
export const isEmail = (value: unknown) => typeof value === "string" && value.length <= 255 && EMAIL.test(value);
export const isUuid = (value: unknown) => typeof value === "string" && UUID.test(value);
export const isObject = (value: unknown) => value !== null && typeof value === "object" && !Array.isArray(value);
export const isVersion = (value: unknown) => Number.isInteger(value) && (value as number) >= 0;
export const isOneOf = (allowed: readonly string[]) => (value: unknown) => typeof value === "string" && allowed.includes(value);
export const isListOf = (item: (value: unknown) => boolean, min: number, max: number) => (value: unknown) =>
  Array.isArray(value) && value.length >= min && value.length <= max && value.every(item);

/** Allowed body fields: each must pass its check; fields marked optional may be omitted. */
export type FieldSpec = Record<string, { check: (value: unknown) => boolean; optional?: boolean }>;

function respond(result: OnboardingResult): NextResponse {
  const headers = { "Cache-Control": "private, no-store" };
  if (result.status === "ok") return NextResponse.json({ status: "ok", data: result.data }, { status: result.httpStatus, headers });
  if (result.status === "failed") return NextResponse.json({ status: "failed", code: result.code }, { status: result.httpStatus, headers });
  return NextResponse.json({ status: result.status }, { status: result.httpStatus, headers });
}

async function readBody(request: Request, spec: FieldSpec): Promise<Record<string, unknown> | NextResponse> {
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    return NextResponse.json({ status: "invalid" }, { status: 415 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  if (body === null || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const input = body as Record<string, unknown>;
  const keys = Object.keys(input);
  if (keys.some((key) => !Object.hasOwn(spec, key))) return NextResponse.json({ status: "invalid" }, { status: 422 });
  for (const [key, rule] of Object.entries(spec)) {
    if (!Object.hasOwn(input, key)) {
      if (rule.optional) continue;
      return NextResponse.json({ status: "invalid" }, { status: 422 });
    }
    if (!rule.check(input[key])) return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  return input;
}

/** A signed-in command: same-origin, CSRF token, session cookie, exact body. */
export async function sessionCommand(
  request: Request,
  path: string,
  spec: FieldSpec = {},
  method: "POST" | "PUT" = "POST",
  headers: Record<string, string> = {},
): Promise<NextResponse> {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const hasFields = Object.keys(spec).length > 0;
  let body: Record<string, unknown> | undefined;
  if (hasFields) {
    const parsed = await readBody(request, spec);
    if (parsed instanceof NextResponse) return parsed;
    body = parsed;
  }
  return respond(await onboardingSessionRequest(handle, method, path, body, headers));
}

/** A signed-in read. */
export async function sessionRead(request: Request, path: string): Promise<NextResponse> {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  return respond(await onboardingSessionRequest(handle, "GET", path));
}

/** A public, token-proved step: same-origin only (there is no session or CSRF cookie yet). */
export async function publicCommand(request: Request, path: string, spec: FieldSpec): Promise<NextResponse> {
  if (!requestHasTrustedOrigin(request)) return NextResponse.json({ status: "invalid" }, { status: 403 });
  const parsed = await readBody(request, spec);
  if (parsed instanceof NextResponse) return parsed;
  return respond(await onboardingPublicRequest(path, parsed, clientAddress(request)));
}

/** A signed-in multipart command with a few files that may each be left out, and exact text fields. */
export async function sessionFilesCommand(
  request: Request,
  path: string,
  files: Record<string, { most: number }>,
  maxBytes: number,
  fields: Record<string, (value: string) => boolean>,
): Promise<NextResponse> {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/form-data")) return NextResponse.json({ status: "invalid" }, { status: 415 });
  let incoming: FormData;
  try {
    incoming = await request.formData();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  const invalid = () => NextResponse.json({ status: "invalid" }, { status: 422 });
  for (const key of incoming.keys()) if (!Object.hasOwn(files, key) && !Object.hasOwn(fields, key)) return invalid();
  const outgoing = new FormData();
  for (const [name, { most }] of Object.entries(files)) {
    const sent = incoming.getAll(name);
    if (sent.length > most) return invalid();
    for (const file of sent) {
      if (!(file instanceof File) || file.size === 0 || file.size > maxBytes) return invalid();
      outgoing.append(name, file, file.name);
    }
  }
  for (const [name, check] of Object.entries(fields)) {
    const value = incoming.getAll(name);
    if (value.length !== 1 || typeof value[0] !== "string" || !check(value[0])) return invalid();
    outgoing.set(name, value[0]);
  }
  return respond(await onboardingSessionMultipart(handle, path, outgoing));
}

/** A signed-in multipart command: a bounded document (which may be left out only when asked for) plus exact text fields. */
export async function sessionMultipartCommand(
  request: Request,
  path: string,
  fileField: string,
  maxBytes: number,
  fields: Record<string, (value: string) => boolean>,
  options: { fileOptional?: boolean; headers?: Record<string, string> } = {},
): Promise<NextResponse> {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/form-data")) return NextResponse.json({ status: "invalid" }, { status: 415 });
  let incoming: FormData;
  try {
    incoming = await request.formData();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  const allowed = new Set([fileField, ...Object.keys(fields)]);
  for (const key of incoming.keys()) if (!allowed.has(key)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const file = incoming.get(fileField);
  const outgoing = new FormData();
  if (file !== null || !options.fileOptional) {
    if (!(file instanceof File) || file.size === 0 || file.size > maxBytes) return NextResponse.json({ status: "invalid" }, { status: 422 });
    outgoing.set(fileField, file, file.name);
  }
  for (const [name, check] of Object.entries(fields)) {
    const value = incoming.get(name);
    if (typeof value !== "string" || !check(value)) return NextResponse.json({ status: "invalid" }, { status: 422 });
    outgoing.set(name, value);
  }
  return respond(await onboardingSessionMultipart(handle, path, outgoing, options.headers));
}
