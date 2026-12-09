import { NextResponse } from "next/server";

import { readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE } from "@/server/auth/bff";
import type { MarkupResult } from "@/server/auth/field-drawing-markups";

/** Spec 348: shared checks for the same-origin markup routes. */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Matches the API's limit (about 300 shapes of hand drawing). */
export const MAX_MARKUP_BODY = 524288;
const STATUS = {
  unauthenticated: 401,
  denied: 403,
  inaccessible: 404,
  invalid: 422,
  conflict: 409,
  unavailable: 502,
} as const;

export function validIds(...ids: string[]) {
  return ids.every((id) => UUID.test(id));
}

export function sessionHandle(request: Request, mutating: boolean) {
  if (mutating && (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)))
    return { error: NextResponse.json({ status: "invalid" }, { status: 403 }) };
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return { error: NextResponse.json({ status: "unauthenticated" }, { status: 401 }) };
  return { handle };
}

/** Reads a JSON object body no larger than the limit; null when it is not one. */
export async function jsonBody(request: Request): Promise<Record<string, unknown> | null> {
  const text = await request.text().catch(() => "");
  if (text.length === 0 || text.length > MAX_MARKUP_BODY) return null;
  try {
    const value = JSON.parse(text);
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

export function answer(result: MarkupResult, key: "markups" | "markup" | "options" | "sources") {
  if (result.status !== "ready") return NextResponse.json({ status: result.status }, { status: STATUS[result.status] });
  return NextResponse.json(
    { status: "ready", [key]: result.body },
    { status: result.httpStatus === 201 ? 201 : 200, headers: { "Cache-Control": "private, no-store" } },
  );
}

export const notFound = () => NextResponse.json({ status: "inaccessible" }, { status: 404 });
export const invalid = () => NextResponse.json({ status: "invalid" }, { status: 422 });
