import { NextResponse } from "next/server";
import { browserSessionPayload, createSession, newOpaqueValue, passwordTokens, requestHasTrustedOrigin, sessionCookies } from "@/server/auth/bff";

export async function POST(request: Request) {
  if (!requestHasTrustedOrigin(request)) return NextResponse.json({ error: "invalid_origin" }, { status: 403 });
  const body = await request.json().catch(() => null) as { email?: string; password?: string } | null;
  if (!body?.email || !body.password) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  const tokens = await passwordTokens(body.email, body.password);
  if (!tokens) return NextResponse.json({ error: "invalid_credentials" }, { status: 401 });
  const session = newOpaqueValue(); const csrf = newOpaqueValue();
  if (!await createSession(session, tokens)) return NextResponse.json({ error: "session_unavailable" }, { status: 503 });
  const response = NextResponse.json(browserSessionPayload(true));
  const cookies = sessionCookies(session, csrf); response.cookies.set(cookies.session.name, cookies.session.value, cookies.session.options); response.cookies.set(cookies.csrf.name, cookies.csrf.value, cookies.csrf.options);
  return response;
}
