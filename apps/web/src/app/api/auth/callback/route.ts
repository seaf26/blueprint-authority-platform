import { NextResponse } from "next/server";
import { authorizationCodeTokens, authorizationTransactionFrom, clearedAuthorizationTransactionCookie, createSession, newOpaqueValue, sessionCookies, statesMatch } from "@/server/auth/bff";

function callbackFailure(error: string): NextResponse {
  const response = NextResponse.json({ error }, { status: 403 });
  const cookie = clearedAuthorizationTransactionCookie();
  response.cookies.set(cookie.name, cookie.value, cookie.options);

  return response;
}

export async function GET(request: Request) {
  const transaction = authorizationTransactionFrom(request);
  const url = new URL(request.url);
  const state = url.searchParams.get("state");
  const code = url.searchParams.get("code");

  if (!transaction || !code || !statesMatch(transaction.state, state)) return callbackFailure("invalid_state");

  const tokens = await authorizationCodeTokens(code, transaction.verifier);
  if (!tokens) return callbackFailure("invalid_callback");

  const session = newOpaqueValue();
  const csrf = newOpaqueValue();
  if (!await createSession(session, tokens)) return callbackFailure("session_unavailable");

  const response = NextResponse.redirect(new URL("/", request.url), 303);
  const cookies = sessionCookies(session, csrf);
  const transactionCookie = clearedAuthorizationTransactionCookie();
  response.cookies.set(cookies.session.name, cookies.session.value, cookies.session.options);
  response.cookies.set(cookies.csrf.name, cookies.csrf.value, cookies.csrf.options);
  response.cookies.set(transactionCookie.name, transactionCookie.value, transactionCookie.options);

  return response;
}
