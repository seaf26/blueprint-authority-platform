import { NextResponse } from "next/server";

import {
  projectDocuments,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
  uploadProjectDocument,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Context = { params: Promise<{ projectId: string }> };

export async function GET(request: Request, { params }: Context) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { projectId } = await params;
  if (!UUID.test(projectId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const result = await projectDocuments(handle, projectId);
  let status = 502;
  if (result.status === "ready") status = 200;
  else if (result.status === "unauthenticated") status = 401;
  else if (result.status === "inaccessible") status = 404;
  return NextResponse.json(result, { status });
}

export async function POST(request: Request, { params }: Context) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { projectId } = await params;
  if (!UUID.test(projectId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/form-data"))
    return NextResponse.json({ status: "invalid" }, { status: 415 });
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  const allowed = ["commandId", "documentId", "kind", "title", "expectedVersion", "file"];
  if ([...form.keys()].length !== allowed.length || [...form.keys()].some((key) => !allowed.includes(key)))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const commandId = form.get("commandId"),
    documentId = form.get("documentId"),
    kind = form.get("kind"),
    title = form.get("title"),
    expected = form.get("expectedVersion"),
    file = form.get("file");
  if (
    typeof commandId !== "string" ||
    !UUID.test(commandId) ||
    typeof documentId !== "string" ||
    !UUID.test(documentId) ||
    typeof kind !== "string" ||
    !["boq", "conditions", "specifications", "penaltyRules"].includes(kind) ||
    typeof title !== "string" ||
    !title.trim() ||
    title.length > 255 ||
    typeof expected !== "string" ||
    !/^(0|[1-9]\d*)$/.test(expected) ||
    !Number.isSafeInteger(Number(expected)) ||
    !(file instanceof File)
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await uploadProjectDocument(handle, projectId, {
    commandId,
    documentId,
    kind,
    title: title.trim(),
    expectedVersion: Number(expected),
    file,
  });
  const status =
    {
      uploaded: 201,
      unauthenticated: 401,
      denied: 403,
      inaccessible: 404,
      conflict: 409,
      invalid: 422,
      unavailable: 502,
    }[result.status] ?? 502;
  return NextResponse.json(result, { status });
}
