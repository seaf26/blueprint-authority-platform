import { NextResponse } from "next/server";

import {
  currentCustomer,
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
 * Instant tender questions (owner request 19 Dec 2026), signed in like the team chat. The channel name is built here: a
 * bidder's own channel (its account) or the project director's "answerers" channel. The API then applies the same rule as
 * reading the questions. Only the connection signature goes back to the browser, never a token.
 */
export async function POST(request: Request, { params }: { params: Promise<{ tenderId: string }> }) {
  const { tenderId } = await params;
  if (!isUuid(tenderId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404, headers });
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) {
    return NextResponse.json({ status: "invalid" }, { status: 403, headers });
  }
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401, headers });
  const body = (await request.json().catch(() => null)) as { socket_id?: unknown; audience?: unknown } | null;
  const socketId = body?.socket_id;
  if (
    typeof socketId !== "string" ||
    !SOCKET_ID.test(socketId) ||
    !["mine", "answerers"].includes(String(body?.audience))
  ) {
    return NextResponse.json({ status: "invalid" }, { status: 422, headers });
  }
  let audience = "answerers";
  if (body?.audience === "mine") {
    const me = await currentCustomer(handle);
    if (me.status === "unauthenticated")
      return NextResponse.json({ status: "unauthenticated" }, { status: 401, headers });
    if (me.status !== "ready") return NextResponse.json({ status: "unavailable" }, { status: 502, headers });
    audience = me.customer.id;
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
        body: JSON.stringify({
          socket_id: socketId,
          channel_name: `private-tender-clarifications.${tenderId}.${audience}`,
        }),
      }),
  );
  if (result.status === "unauthenticated")
    return NextResponse.json({ status: "unauthenticated" }, { status: 401, headers });
  if (result.status !== "response" || !result.response.ok) {
    return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404, headers });
  }
  const answer = (await result.response.json().catch(() => null)) as { auth?: unknown } | null;
  if (typeof answer?.auth !== "string") return NextResponse.json({ status: "unavailable" }, { status: 502, headers });
  return NextResponse.json(
    { auth: answer.auth, channel: `private-tender-clarifications.${tenderId}.${audience}` },
    { headers },
  );
}
