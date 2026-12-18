import { NextResponse } from "next/server";

import {
  getSessionCredentials,
  readCookie,
  refreshTokens,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  rotateSession,
  SESSION_COOKIE,
} from "@/server/auth/bff";
import { requestWithCurrentSession } from "@/server/auth/dashboard-data.mjs";
import { isUuid } from "@/server/onboarding/route-helpers";

const SOCKET_ID = /^\d{1,20}\.\d{1,20}$/;
const headers = { "Cache-Control": "private, no-store" };

/**
 * Instant team chat (owner request 18 Dec 2026): signs this page's WebSocket connection in to the one contract chat in the
 * address. The channel name is built here, so a page can never ask to listen to anything else; the API then applies the
 * same rule as reading the chat. Only the connection signature goes back to the browser, never a token.
 */
export async function POST(request: Request, { params }: { params: Promise<{ contractId: string }> }) {
  const { contractId } = await params;
  if (!isUuid(contractId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404, headers });
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) {
    return NextResponse.json({ status: "invalid" }, { status: 403, headers });
  }
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401, headers });
  const body = (await request.json().catch(() => null)) as { socket_id?: unknown } | null;
  const socketId = body?.socket_id;
  if (typeof socketId !== "string" || !SOCKET_ID.test(socketId)) {
    return NextResponse.json({ status: "invalid" }, { status: 422, headers });
  }
  const base = process.env.IDENTITY_API_BASE_URL;
  if (!base) return NextResponse.json({ status: "unavailable" }, { status: 502, headers });

  const result = await requestWithCurrentSession(
    handle,
    { getSessionCredentials, refreshTokens, rotateSession },
    (accessToken: string) =>
      fetch(new URL("/api/broadcasting/auth", base), {
        method: "POST",
        cache: "no-store",
        redirect: "error",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ socket_id: socketId, channel_name: `private-contract-team-chat.${contractId}` }),
      }),
  );
  if (result.status === "unauthenticated")
    return NextResponse.json({ status: "unauthenticated" }, { status: 401, headers });
  if (result.status !== "response" || !result.response.ok) {
    return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404, headers });
  }
  const answer = (await result.response.json().catch(() => null)) as { auth?: unknown } | null;
  if (typeof answer?.auth !== "string") return NextResponse.json({ status: "unavailable" }, { status: 502, headers });
  return NextResponse.json({ auth: answer.auth }, { headers });
}
