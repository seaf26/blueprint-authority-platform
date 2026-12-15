import { NextResponse } from "next/server";

import { readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE } from "@/server/auth/bff";
import { planSiteAgentRequest } from "@/server/auth/site-assistant";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

/** Spec 357: the site agent splits one request into site-form drafts. Nothing is sent here. */
export async function POST(request: Request, { params }: { params: Promise<{ contractId: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId } = await params;
  if (!UUID.test(contractId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  const text = form.get("request");
  const photo = form.get("photo");
  if (
    [...form.keys()].some((key) => !["request", "locale", "photo"].includes(key)) ||
    typeof text !== "string" ||
    !text.trim() ||
    text.length > 2000 ||
    (photo !== null && (!(photo instanceof File) || !PHOTO_TYPES.has(photo.type) || photo.size > 5 * 1024 * 1024))
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await planSiteAgentRequest(handle, contractId, {
    request: text.trim(),
    locale: form.get("locale") === "ar" ? "ar" : "en",
    photo: photo instanceof File ? photo : null,
  });
  const status =
    (
      {
        ready: 200,
        unauthenticated: 401,
        denied: 403,
        inaccessible: 404,
        disabled: 404,
        declined: 422,
        "limit-reached": 429,
        busy: 503,
        unavailable: 502,
      } as Record<string, number>
    )[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
