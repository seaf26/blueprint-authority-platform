import { NextResponse } from "next/server";

import {
  browserSessionPayload,
  createSession,
  newOpaqueValue,
  passwordTokens,
  requestHasTrustedOrigin,
  sessionCookies,
} from "@/server/auth/bff";
import {
  isLocalPreviewApiBase,
  isLocalPreviewHost,
  isPreviewLoginEnabled,
  previewLoginCredentials,
} from "@/server/auth/preview-login.mjs";

export async function POST(request: Request) {
  if (!requestHasTrustedOrigin(request)) return NextResponse.json({ error: "invalid_origin" }, { status: 403 });
  const hostname = new URL(request.url).hostname;
  if (!isLocalPreviewHost(hostname)) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (!isPreviewLoginEnabled(process.env)) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (!isLocalPreviewApiBase(process.env.IDENTITY_API_BASE_URL)) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const body = (await request.json().catch(() => null)) as { role?: unknown } | null;
  const credentials = previewLoginCredentials(body?.role, process.env, hostname);
  if (!credentials) return NextResponse.json({ error: "invalid_request" }, { status: 400 });

  try {
    const tokens = await passwordTokens(credentials.email, credentials.password);
    if (!tokens) return NextResponse.json({ error: "invalid_credentials" }, { status: 401 });

    const session = newOpaqueValue();
    const csrf = newOpaqueValue();
    if (!(await createSession(session, tokens))) {
      return NextResponse.json({ error: "session_unavailable" }, { status: 503 });
    }

    const response = NextResponse.json(browserSessionPayload(true));
    const cookies = sessionCookies(session, csrf);
    response.cookies.set(cookies.session.name, cookies.session.value, cookies.session.options);
    response.cookies.set(cookies.csrf.name, cookies.csrf.value, cookies.csrf.options);
    return response;
  } catch {
    return NextResponse.json({ error: "session_unavailable" }, { status: 503 });
  }
}
