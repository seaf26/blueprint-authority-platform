import { NextResponse } from "next/server";

import {
  browserSessionPayload,
  createSession,
  newOpaqueValue,
  passwordTokens,
  requestHasTrustedOrigin,
  sessionCookies,
  startSignIn,
  verifySignInCode,
} from "@/server/auth/bff";
import { clientAddress } from "@/server/auth/client-address";

const noStore = { "Cache-Control": "no-store" };

/**
 * Two calls share this route (spec 349). Without a code it checks the password and either signs in or asks the
 * API to email a code (answered 202, no session). With challengeId and code it checks the code, then signs in.
 */
export async function POST(request: Request) {
  if (!requestHasTrustedOrigin(request)) return NextResponse.json({ error: "invalid_origin" }, { status: 403 });
  const body = (await request.json().catch(() => null)) as {
    email?: string;
    password?: string;
    challengeId?: string;
    code?: string;
  } | null;
  if (!body?.email || !body.password) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  const withCode = typeof body.code === "string" || typeof body.challengeId === "string";

  if (withCode) {
    if (typeof body.code !== "string" || typeof body.challengeId !== "string")
      return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    const verdict = await verifySignInCode(body.challengeId, body.code, clientAddress(request));
    if (verdict === "unavailable")
      return NextResponse.json({ error: "unavailable" }, { status: 503, headers: noStore });
    if (verdict === "wrong") return NextResponse.json({ error: "invalid_code" }, { status: 401, headers: noStore });
  } else {
    const start = await startSignIn(body.email, body.password, clientAddress(request));
    if (start.status === "rejected")
      return NextResponse.json({ error: "invalid_credentials" }, { status: 401, headers: noStore });
    if (start.status === "unavailable")
      return NextResponse.json({ error: "unavailable" }, { status: 503, headers: noStore });
    if (start.status === "rate-limited")
      return NextResponse.json(
        { error: "rate_limited", retryAfter: start.retryAfter },
        { status: 429, headers: noStore },
      );
    if (start.status === "code") {
      return NextResponse.json(
        {
          twoStep: true,
          challengeId: start.challengeId,
          expiresInSeconds: start.expiresInSeconds,
          resendAfterSeconds: start.resendAfterSeconds,
        },
        { status: 202, headers: noStore },
      );
    }
  }

  const tokens = await passwordTokens(body.email, body.password);
  if (!tokens) return NextResponse.json({ error: "invalid_credentials" }, { status: 401 });
  const session = newOpaqueValue();
  const csrf = newOpaqueValue();
  if (!(await createSession(session, tokens)))
    return NextResponse.json({ error: "session_unavailable" }, { status: 503 });
  const response = NextResponse.json(browserSessionPayload(true));
  const cookies = sessionCookies(session, csrf);
  response.cookies.set(cookies.session.name, cookies.session.value, cookies.session.options);
  response.cookies.set(cookies.csrf.name, cookies.csrf.value, cookies.csrf.options);
  return response;
}
