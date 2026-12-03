import { NextResponse } from "next/server";

import {
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
  uploadSiteContractorDrawingEvidence,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DISCIPLINES = ["Architectural", "Structural", "Mechanical", "Electrical", "Plumbing"] as const;
type Discipline = (typeof DISCIPLINES)[number];
type Context = { params: Promise<{ contractId: string; drawingId: string }> };

export async function POST(request: Request, { params }: Context) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, drawingId } = await params;
  const commandId = request.headers.get("idempotency-key");
  if (!UUID.test(contractId) || !UUID.test(drawingId))
    return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  if (
    !commandId ||
    !UUID.test(commandId) ||
    !(request.headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/form-data")
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  const entries = [...form.entries()];
  const keys = entries.map(([key]) => key).sort();
  const file = form.get("file");
  const designRevisionId = form.get("designRevisionId");
  const designRevisionBusinessVersion = Number(form.get("designRevisionBusinessVersion"));
  const discipline = form.get("discipline");
  if (
    keys.join(",") !== ["designRevisionBusinessVersion", "designRevisionId", "discipline", "file"].join(",") ||
    !(file instanceof File) ||
    typeof designRevisionId !== "string" ||
    !UUID.test(designRevisionId) ||
    !Number.isSafeInteger(designRevisionBusinessVersion) ||
    designRevisionBusinessVersion < 1 ||
    typeof discipline !== "string" ||
    !DISCIPLINES.includes(discipline as Discipline)
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await uploadSiteContractorDrawingEvidence(handle, {
    contractId,
    drawingId,
    commandId,
    designRevisionId,
    designRevisionBusinessVersion,
    discipline: discipline as Discipline,
    file,
  });
  const status =
    (
      {
        uploaded: 201,
        unauthenticated: 401,
        denied: 403,
        inaccessible: 404,
        conflict: 409,
        invalid: 422,
        unavailable: 502,
      } as Record<string, number>
    )[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
