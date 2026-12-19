import { NextResponse } from "next/server";

import { readCookie, SESSION_COOKIE } from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type RouteContext = { params: Promise<{ tenderId: string; fileVersionId: string }> };

const PRIVATE_HEADERS = { "Cache-Control": "private, no-store, max-age=0", Pragma: "no-cache" };

type ViewerData = {
  status?: string;
  viewer?: { document_urn?: string; access_token?: string; expires_in?: number; region?: string };
};

/** The viewer state of one issued tender drawing. The Autodesk token in a ready result is never cached. */
export async function GET(request: Request, { params }: RouteContext) {
  const reply = (body: Record<string, unknown>, status = 200) =>
    NextResponse.json(body, { status, headers: PRIVATE_HEADERS });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return reply({ status: "unauthenticated" }, 401);
  const { tenderId, fileVersionId } = await params;
  if (!UUID.test(tenderId) || !UUID.test(fileVersionId)) return reply({ status: "inaccessible" }, 404);

  const retry = new URL(request.url).searchParams.get("retry") === "1" ? "?retry=1" : "";
  const result = await onboardingSessionRequest(
    handle,
    "GET",
    `/api/v1/tenders/${tenderId}/documents/${fileVersionId}/viewer${retry}`,
  );
  if (result.status !== "ok") return reply({ status: "unavailable" }, result.httpStatus);

  const data = (result.data ?? {}) as ViewerData;
  if (data.status !== "ready") return reply({ status: data.status ?? "unavailable" });
  return reply({
    status: "ready",
    viewer: {
      documentUrn: data.viewer?.document_urn,
      accessToken: data.viewer?.access_token,
      expiresIn: data.viewer?.expires_in,
      region: data.viewer?.region,
    },
  });
}
